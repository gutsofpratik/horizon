import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {OAuthClientProvider} from '@modelcontextprotocol/sdk/client/auth.js';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';
import Ajv2019 from 'ajv/dist/2019.js';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import {ToolError,type ToolRegistry} from '../tools/registry.ts';
import {GOOGLE_DEFAULT_SCOPES,OAUTH_PROVIDER_REGISTRY,isGoogleMcpUrl,providerKeyForUrl} from '../skills/app-mcp-defaults.ts';

type Session={client?:Client;status:string;error?:string;authorizationUrl?:string;toolCount?:number};
type PendingState={id:string;expires:number;kind?:'google'|'mcp';callback?:string};
export class ConnectorManager {
 private sessions=new Map<string,Session>();
 private pending=new Map<string,Promise<any>>();
 private states=new Map<string,PendingState>();
 private ajv=new Ajv({strict:false,allErrors:true,validateFormats:false});
 private ajv2020=new Ajv2020({strict:false,allErrors:true,validateFormats:false});
 private ajv2019=new Ajv2019({strict:false,allErrors:true,validateFormats:false});
 constructor(private app:AppContext,private tools:ToolRegistry){}
 private secret(id:string){return this.app.store.get('connector_credentials',id)??{id};}
 private persist(id:string,patch:any){this.app.store.put('connector_credentials',{...this.secret(id),...patch,id});}
 list(){return this.app.store.list('mcp').map(item=>({id:item.id,name:item.name,url:item.url,type:'http',authMode:item.authMode??(item.apiKey?'bearer':'oauth'),clientId:this.secret(item.id).client?.client_id??'',hasApiKey:!!(this.secret(item.id).apiKey??item.apiKey),...this.view(item.id)}));}
 toolEntries(id:string,offset=0,limit=20){if(!this.app.store.get('mcp',id))throw new ToolError('CONNECTOR_NOT_FOUND','Choose a saved connector');const prefix=this.prefix(id);const entries=[...this.tools.tools.values()].filter(tool=>tool.name.startsWith(prefix));return {tools:entries.slice(offset,offset+limit).map(tool=>({name:tool.name,description:tool.description})),next_offset:offset+limit<entries.length?offset+limit:null,total:entries.length,status:this.view(id).status};}
 ownsTool(id:string,name:string){return this.sessions.get(id)?.status==='connected'&&name.startsWith(this.prefix(id))&&this.tools.tools.has(name);}
 async resources(id:string,cursor?:string){const client=this.sessions.get(id)?.client;if(!client||this.sessions.get(id)?.status!=='connected')throw new ToolError('CONNECTOR_NOT_CONNECTED','Connect and authorize this server in Customize first');if(!client.getServerCapabilities()?.resources)throw new ToolError('RESOURCE_UNAVAILABLE','This MCP server does not expose resources');const page=await client.listResources(cursor?{cursor}:undefined,{timeout:30000});const seen=this.app.ephemeral.get('mcp-resources:'+id)??new Set<string>();for(const item of page.resources)if(seen.size<1000)seen.add(item.uri);this.app.ephemeral.set('mcp-resources:'+id,seen);return {resources:page.resources.slice(0,100),next_cursor:page.nextCursor??null};}
 async readResource(id:string,uri:string,signal:AbortSignal){const client=this.sessions.get(id)?.client;if(!client||this.sessions.get(id)?.status!=='connected')throw new ToolError('CONNECTOR_NOT_CONNECTED','Connect and authorize this server in Customize first');if(!this.app.ephemeral.get('mcp-resources:'+id)?.has(uri))throw new ToolError('RESOURCE_NOT_DISCOVERED','List this connector resources before reading an observed URI');const result=await client.readResource({uri},{signal,timeout:30000});let remaining=30000;return {contents:result.contents.map(content=>{if('text' in content){const text=String(content.text).slice(0,remaining);remaining-=text.length;return {uri:content.uri,mimeType:content.mimeType,text,truncated:text.length<String(content.text).length};}return {uri:content.uri,mimeType:content.mimeType,binary:true,reason:'Binary MCP resources are not included in model context'};})};}
 view(id:string){const session=this.sessions.get(id);return {status:session?.status??'disconnected',error:session?.error,authorizationUrl:session?.authorizationUrl,toolCount:session?.toolCount??0,toolPrefix:this.prefix(id)};}
 async save(body:any){
  const parsed=new URL(String(body.url));
  if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)throw new Error('Enter an HTTP or HTTPS MCP URL without embedded credentials');
  if(parsed.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(parsed.hostname))throw new Error('Use HTTPS for remote MCP servers; plain HTTP is allowed only for local servers');
  const name=String(body.name??'').trim();if(!name)throw new Error('Enter a connector name');
  const id=String(body.id??randomUUID()),old=this.app.store.get('mcp',id);
  const mode=['oauth','bearer','none'].includes(body.authMode)?body.authMode:'oauth';
  const changed=old&&(old.url!==parsed.href||(old.authMode??'oauth')!==mode||body.clientId!==undefined&&body.clientId!==(this.secret(id).client?.client_id??''));
  await this.disconnect(id,false);
  if(changed)this.app.store.delete('connector_credentials',id);
  if(body.apiKey!==undefined)this.persist(id,{apiKey:String(body.apiKey)});
  else if(old?.apiKey&&old.url===parsed.href&&mode==='bearer')this.persist(id,{apiKey:old.apiKey});
  if(body.clientId)this.persist(id,{client:{...this.secret(id).client,client_id:String(body.clientId),...(body.clientSecret?{client_secret:String(body.clientSecret)}:{})}});
  this.app.store.put('mcp',{id,name,url:parsed.href,type:'http',authMode:mode,...(body.headers||old?.headers?{headers:body.headers??old?.headers}:{}),...(body.pluginId||old?.pluginId?{pluginId:body.pluginId??old?.pluginId}:{})});
  return this.list().find(item=>item.id===id);
 }
 private clearStates(id:string){for(const [state,value] of this.states)if(value.id===id)this.states.delete(state);}
 private unregister(id:string){this.app.ephemeral.delete('mcp-resources:'+id);const prefix=this.prefix(id);for(const name of this.tools.tools.keys())if(name.startsWith(prefix))this.tools.tools.delete(name);}
 private prefix(id:string){return 'connector_'+createHash('sha256').update(id).digest('hex').slice(0,10)+'_';}
 async disconnect(id:string,forget=true){
  if(this.pending.has(id))throw new Error('A connection is already in progress. Wait for it to finish.');
  const session=this.sessions.get(id);this.sessions.set(id,{status:'disconnected'});this.unregister(id);this.clearStates(id);
  if(session?.client)await session.client.close().catch(()=>{});
  this.persist(id,{enabled:false,...(forget?{tokens:undefined,verifier:undefined}:{} )});
 }
 async remove(id:string){await this.disconnect(id);this.app.store.delete('mcp',id);this.app.store.delete('connector_credentials',id);this.sessions.delete(id);}
 private providerCred(providerId:string){return this.app.store.get('oauth_credentials',providerId)??{id:providerId};}
 listOAuthCredentials(callbackBase:string){
  const conns=this.list();
  return OAUTH_PROVIDER_REGISTRY.map(spec=>{
   const saved=this.providerCred(spec.id);
   const related=conns.filter(c=>providerKeyForUrl(c.url)===spec.id);
   return {
    ...spec,
    redirectUri:`${callbackBase}/api/connectors/oauth/callback`,
    clientId:saved.clientId??'',
    hasClientSecret:Boolean(saved.clientSecret),
    hasApiKey:Boolean(saved.apiKey),
    authorized:Boolean(saved.tokens?.access_token),
    selectedScopes:Array.isArray(saved.selectedScopes)&&saved.selectedScopes.length?saved.selectedScopes:(spec.defaultScopes??[]).map(s=>s.id),
    connectedCount:related.filter(c=>c.status==='connected').length,
    installedCount:related.length
   };
  });
 }
 saveOAuthCredential(providerId:string,body:any){
  const old=this.providerCred(providerId);
  const next:any={...old,id:providerId};
  if(body.clientId!==undefined)next.clientId=String(body.clientId).trim();
  if(body.clientSecret!==undefined&&String(body.clientSecret).trim())next.clientSecret=String(body.clientSecret).trim();
  if(body.apiKey!==undefined&&String(body.apiKey).trim())next.apiKey=String(body.apiKey).trim();
  if(Array.isArray(body.selectedScopes))next.selectedScopes=body.selectedScopes.filter((x:any)=>typeof x==='string');
  this.app.store.put('oauth_credentials',next);
  for(const item of this.app.store.list('mcp')){
   if(providerKeyForUrl(item.url)!==providerId)continue;
   if(next.clientId){
    this.persist(item.id,{client:{...this.secret(item.id).client,client_id:next.clientId,...(next.clientSecret?{client_secret:next.clientSecret}:{})}});
   }
   if(next.apiKey&&!isGoogleMcpUrl(item.url)){
    this.persist(item.id,{apiKey:next.apiKey});
   }
  }
  return this.listOAuthCredentials('').find(item=>item.id===providerId);
 }
 removeOAuthCredential(providerId:string){
  this.app.store.delete('oauth_credentials',providerId);
  return {ok:true};
 }
 beginProviderOAuth(providerId:string,callback:string){
  if(providerId==='google'){
   const cred=this.providerCred('google');
   if(!cred.clientId||!cred.clientSecret)throw new Error('Save your Google OAuth Client ID and Client Secret first.');
   const scopes=(Array.isArray(cred.selectedScopes)&&cred.selectedScopes.length?cred.selectedScopes:GOOGLE_DEFAULT_SCOPES.map(s=>s.id)).join(' ');
   this.clearStates('oauth:google');
   const state=randomBytes(32).toString('hex');
   this.states.set(state,{id:'oauth:google',expires:Date.now()+10*60_000,kind:'google',callback});
   const params=new URLSearchParams({client_id:cred.clientId,redirect_uri:callback,response_type:'code',scope:scopes,access_type:'offline',prompt:'consent',state});
   return {authorizationUrl:`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`};
  }
  const matching=this.app.store.list('mcp').find(item=>providerKeyForUrl(item.url)===providerId);
  if(matching)return this.begin(matching.id,callback);
  throw new Error('Install an app using this provider in Customize → Apps first, then connect it.');
 }
 private async refreshGoogleToken(cred:any):Promise<string|undefined>{
  const tokens=cred.tokens;
  if(!tokens?.access_token)return undefined;
  if(!tokens.expires_at||Date.now()<tokens.expires_at-60_000)return tokens.access_token;
  if(!tokens.refresh_token||!cred.clientId||!cred.clientSecret)return tokens.access_token;
  const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:cred.clientId,client_secret:cred.clientSecret,refresh_token:tokens.refresh_token,grant_type:'refresh_token'})});
  if(!res.ok)return undefined;
  const fresh:any=await res.json();
  const updated={...tokens,access_token:fresh.access_token,expires_at:Date.now()+Number(fresh.expires_in??3600)*1000};
  this.app.store.put('oauth_credentials',{...cred,id:'google',tokens:updated});
  return updated.access_token;
 }
 private provider(id:string,redirectUrl:string):OAuthClientProvider {
  const item=this.app.store.get('mcp',id);
  const pKey=item?providerKeyForUrl(item.url):undefined;
  const shared=pKey?this.providerCred(pKey):undefined;
  const localClient=this.secret(id).client;
  const effectiveClient=localClient?.client_id?localClient:(shared?.clientId?{client_id:shared.clientId,...(shared.clientSecret?{client_secret:shared.clientSecret}:{})}:undefined);
  return {
   redirectUrl,
   clientMetadata:{client_name:'Horizon',redirect_uris:[redirectUrl],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:effectiveClient?.client_secret?'client_secret_post':'none'},
   state:()=>{this.clearStates(id);const state=randomBytes(32).toString('hex');this.states.set(state,{id,expires:Date.now()+10*60_000,kind:'mcp'});return state;},
   clientInformation:()=>effectiveClient,
   saveClientInformation:client=>this.persist(id,{client}),
   tokens:()=>this.secret(id).tokens,
   saveTokens:tokens=>this.persist(id,{tokens}),
   saveCodeVerifier:verifier=>this.persist(id,{verifier}),
   codeVerifier:()=>{const verifier=this.secret(id).verifier;if(!verifier)throw new Error('Authorization expired. Connect again.');return verifier;},
   redirectToAuthorization:url=>{const parsed=new URL(url);if(parsed.protocol!=='https:'&&!(parsed.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(parsed.hostname)))throw new Error('Authorization requires HTTPS');this.unregister(id);this.sessions.set(id,{...this.sessions.get(id),status:'authorization_required',authorizationUrl:url.href});},
   invalidateCredentials:scope=>{const patch:any={};if(scope==='all'||scope==='client')patch.client=undefined;if(scope==='all'||scope==='tokens')patch.tokens=undefined;if(scope==='all'||scope==='verifier')patch.verifier=undefined;if(scope==='all'||scope==='discovery')patch.discovery=undefined;this.persist(id,patch);},
   saveDiscoveryState:discovery=>this.persist(id,{discovery}),discoveryState:()=>this.secret(id).discovery
  };
 }
 connect(id:string,callback:string,code?:string):Promise<any>{
  if(this.pending.has(id))return this.pending.get(id)!;
  const operation=this.establish(id,callback,code).finally(()=>this.pending.delete(id));this.pending.set(id,operation);return operation;
 }
 async reconnectSaved(id:string){
  if(!this.app.store.get('mcp',id))throw new ToolError('CONNECTOR_NOT_FOUND','Choose a saved connector');
  const callback=this.secret(id).callback;
  if(typeof callback!=='string'||!callback)throw new ToolError('CONNECTOR_SETUP_REQUIRED','Connect and authorize this saved connector once in Settings before the agent can reconnect it');
  await this.connect(id,callback);
  const view=this.view(id);
  return {status:view.status,toolCount:view.toolCount,...(view.status==='authorization_required'?{next:'Complete authorization in Settings → Connectors. The agent cannot grant itself authorization.'}:{})};
 }
 private async establish(id:string,callback:string,code?:string){
  const item=this.app.store.get('mcp',id);if(!item)throw new Error('Connector not found');
  const previous=this.sessions.get(id);this.unregister(id);if(previous?.client)await previous.client.close().catch(()=>{});
  this.sessions.set(id,{status:'connecting'});
  let client:Client|undefined;
  try{
   const credentials=this.secret(id);
   const pKey=providerKeyForUrl(item.url);
   const sharedCred=pKey?this.providerCred(pKey):undefined;
   const mode=item.authMode??(item.apiKey?'bearer':'oauth');
   let token=credentials.apiKey??item.apiKey??(!isGoogleMcpUrl(item.url)?sharedCred?.apiKey:undefined);
    const requestHeaders:Record<string,string>=item.headers&&typeof item.headers==='object'?{...item.headers}:{};
    const isGoogle=isGoogleMcpUrl(item.url);

    if(isGoogle){
     const googleCred=this.providerCred('google');
     if(!googleCred.clientId||!googleCred.clientSecret){
      this.sessions.set(id,{status:'credentials_required',error:'Set your Google OAuth Client ID & Client Secret in Settings → Workspace → Credentials to authorize your Google account.'});
      return this.view(id);
     }
     const accessToken=await this.refreshGoogleToken(googleCred);
     if(!accessToken&&!code){
      const scopes=(Array.isArray(googleCred.selectedScopes)&&googleCred.selectedScopes.length?googleCred.selectedScopes:GOOGLE_DEFAULT_SCOPES.map(s=>s.id)).join(' ');
      this.clearStates(id);
      const state=randomBytes(32).toString('hex');
      this.states.set(state,{id,expires:Date.now()+10*60_000,kind:'google',callback});
      const params=new URLSearchParams({client_id:googleCred.clientId,redirect_uri:callback,response_type:'code',scope:scopes,access_type:'offline',prompt:'consent',state});
      this.sessions.set(id,{status:'authorization_required',authorizationUrl:`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`});
      return this.view(id);
     }
     if(accessToken)requestHeaders.Authorization='Bearer '+accessToken;
    }

    if(mode==='bearer'&&!token)throw new Error('Enter an API key or bearer token before connecting.');
    if(mode==='bearer'&&token)requestHeaders.Authorization='Bearer '+token;
    const transport=new StreamableHTTPClientTransport(new URL(item.url),{
     ...(!isGoogle&&mode==='oauth'?{authProvider:this.provider(id,callback)}:{}),
     ...(Object.keys(requestHeaders).length?{requestInit:{headers:requestHeaders}}:{}),
     fetch:async(input,init)=>{
      let nextInit=init;
      if(isGoogle){
       const fresh=await this.refreshGoogleToken(this.providerCred('google'));
       if(fresh){
        const hdrs=new Headers(init?.headers);
        hdrs.set('Authorization','Bearer '+fresh);
        nextInit={...init,headers:hdrs};
       }
      }
      return fetch(input,{...nextInit,signal:AbortSignal.any([...(nextInit?.signal?[nextInit.signal]:[]),AbortSignal.timeout(120_000)])});
     }
    });
    if(code&&!isGoogle)await transport.finishAuth(code);
   client=new Client({name:'Horizon',version:'0.1.0'},{capabilities:{}});
   await client.connect(transport,{timeout:30_000});
   const remote:any[]=[];let cursor:string|undefined;const cursors=new Set<string>();
   if(client.getServerCapabilities()?.tools)do{const page=await client.listTools(cursor?{cursor}:undefined,{timeout:30_000});remote.push(...page.tools);cursor=page.nextCursor;if(cursor&&cursors.has(cursor))throw new Error('Connector returned repeated tool pages');if(cursor)cursors.add(cursor);if(remote.length>256)throw new Error('Connector exposes too many tools (maximum 256)');}while(cursor);
   const connected=client;
   for(const tool of remote){
    const validator=/2020-12/.test(tool.inputSchema.$schema??'')?this.ajv2020:/2019-09/.test(tool.inputSchema.$schema??'')?this.ajv2019:this.ajv;
    const validate=validator.compile(tool.inputSchema);
    const name=this.prefix(id)+String(tool.name).replace(/[^a-zA-Z0-9_]/g,'_').slice(0,28)+'_'+createHash('sha256').update(tool.name).digest('hex').slice(0,6);
    this.tools.register({name,capability:'connector',description:`${item.name}: ${tool.description??tool.name}`.slice(0,2000),input:z.record(z.string(),z.unknown()),inputSchema:tool.inputSchema,
     available:()=>this.sessions.get(id)?.status==='connected'?null:'Connector is not connected. Connect it in Customize → Apps.',
     handler:async(args,ctx)=>{if(!validate(args))throw new ToolError('INVALID_ARGUMENTS',validator.errorsText(validate.errors));try{const result:any=await connected.callTool({name:tool.name,arguments:args as Record<string,unknown>},undefined,{signal:ctx.signal,timeout:120_000});if(result.isError)throw new ToolError('CONNECTOR_TOOL_FAILED',result.content.filter((block:any)=>block.type==='text').map((block:any)=>block.text).join('\n')||'Connector tool failed');return {content:result.content,structuredContent:result.structuredContent,summary:`${item.name}: ${tool.name} completed`};}catch(error){if(this.sessions.get(id)?.status==='authorization_required')this.unregister(id);throw error;}}
    });
   }
   connected.onclose=()=>{if(this.sessions.get(id)?.client===connected){this.unregister(id);this.sessions.set(id,{status:'disconnected',error:'Connection closed. Reconnect to use its tools.'});}};
   this.sessions.set(id,{status:'connected',client:connected,toolCount:remote.length});this.persist(id,{enabled:true,callback,verifier:undefined});
  }catch(error){if(client)await client.close().catch(()=>{});this.unregister(id);if(this.sessions.get(id)?.status!=='authorization_required'){const raw=String((error as Error).message);const needsCreds=/dynamic client registration|403.*(oauth|register|forbidden)|does not support.*registration/i.test(raw);if(needsCreds)this.sessions.set(id,{status:'credentials_required',error:'Add OAuth Client ID & Secret (or API key) in Settings → Workspace → Credentials.'});else this.sessions.set(id,{status:'error',error:raw.slice(0,600)});}}
  return this.view(id);
 }
 async complete(state:string,code?:string,denied?:string){
  const pending=this.states.get(state);if(!pending||pending.expires<Date.now()){if(pending){this.states.delete(state);this.sessions.set(pending.id,{status:'error',error:'Authorization expired. Connect again.'});}throw new Error('Invalid or expired authorization. Connect again.');}
  this.states.delete(state);
  if(denied||!code){this.persist(pending.id,{verifier:undefined});if(pending.id!=='oauth:google')this.sessions.set(pending.id,{status:'error',error:'Authorization was declined. Connect again when ready.'});throw new Error('Authorization was declined');}
  if(pending.kind==='google'){
   const cred=this.providerCred('google');
   const redirectUri=pending.callback||this.secret(pending.id).callback;
   const tokenRes=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:cred.clientId??'',client_secret:cred.clientSecret??'',redirect_uri:redirectUri,grant_type:'authorization_code'})});
   const tokenJson:any=await tokenRes.json();
   if(!tokenRes.ok||!tokenJson.access_token)throw new Error(tokenJson.error_description??tokenJson.error??'Google token exchange failed');
   const existingTokens=cred.tokens??{};
   this.app.store.put('oauth_credentials',{...cred,id:'google',tokens:{access_token:tokenJson.access_token,refresh_token:tokenJson.refresh_token??existingTokens.refresh_token,expires_at:Date.now()+Number(tokenJson.expires_in??3600)*1000,scope:tokenJson.scope}});
   if(pending.id==='oauth:google'){
    for(const item of this.app.store.list('mcp'))if(isGoogleMcpUrl(item.url))await this.connect(item.id,redirectUri,'authorized').catch(()=>{});
    return {status:'connected'};
   }
   const primary=await this.connect(pending.id,redirectUri,'authorized');
   for(const item of this.app.store.list('mcp'))if(item.id!==pending.id&&isGoogleMcpUrl(item.url))await this.connect(item.id,redirectUri,'authorized').catch(()=>{});
   return primary;
  }
  const callback=this.secret(pending.id).callback;
  const result=await this.connect(pending.id,callback,code);if(result.status!=='connected')throw new Error(result.error??'Authorization did not complete');return result;
 }
 begin(id:string,callback:string){if(!this.app.store.get('mcp',id))throw new Error('Connector not found');this.persist(id,{callback});return this.connect(id,callback);}
 async browserCallback(value:string){
  const url=new URL(value),state=url.searchParams.get('state')??'',pending=this.states.get(state);
  if(!pending)return null;const expectedRaw=pending.callback||this.secret(pending.id).callback;if(!expectedRaw)return null;const expected=new URL(expectedRaw);
  if(url.origin!==expected.origin||url.pathname!==expected.pathname)return null;
  try{await this.complete(state,url.searchParams.get('code')??undefined,url.searchParams.get('error')??undefined);return {status:200,body:'<!doctype html><h1>Connected to Horizon</h1><p>You can return to your chat.</p>'};}
  catch{return {status:400,body:'<!doctype html><h1>Authorization did not complete</h1><p>Return to Connectors for the status and try again.</p>'};}
 }
 async restore(){for(const item of this.app.store.list('mcp')){const credentials=this.secret(item.id);if(credentials.enabled&&credentials.callback)await this.connect(item.id,credentials.callback);}}
 async close(){await Promise.allSettled([...this.pending.values()]);await Promise.allSettled([...this.sessions.values()].map(session=>session.client?.close()));}
}

export function registerConnectors(app:FastifyInstance,context:AppContext,tools:ToolRegistry){
 const manager=new ConnectorManager(context,tools);context.connectors=manager;
 app.get('/api/connectors',async()=>manager.list());
 app.get('/api/oauth-credentials',async(request:any)=>manager.listOAuthCredentials(`http://${request.headers.host}`));
 app.post('/api/oauth-credentials/:providerId',async(request:any)=>manager.saveOAuthCredential(request.params.providerId,request.body??{}));
 app.post('/api/oauth-credentials/:providerId/authorize',async(request:any)=>manager.beginProviderOAuth(request.params.providerId,`http://${request.headers.host}/api/connectors/oauth/callback`));
 app.delete('/api/oauth-credentials/:providerId',async(request:any)=>manager.removeOAuthCredential(request.params.providerId));
 app.post('/api/connectors',async(request:any)=>manager.save(request.body));
 app.get('/api/connectors/:id/tools',async(request:any)=>manager.toolEntries(request.params.id,Number(request.query?.offset??0),Number(request.query?.limit??256)));
 app.post('/api/connectors/:id/connect',async(request:any)=>manager.begin(request.params.id,`http://${request.headers.host}/api/connectors/oauth/callback`));
 app.post('/api/connectors/:id/disconnect',async(request:any)=>{await manager.disconnect(request.params.id);return manager.view(request.params.id);});
 app.delete('/api/connectors/:id',async(request:any)=>{await manager.remove(request.params.id);return {ok:true};});
 app.get('/api/connectors/oauth/callback',async(request:any,reply)=>{
  reply.header('Cache-Control','no-store').header('Referrer-Policy','no-referrer').header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'");
  try{await manager.complete(String(request.query.state??''),request.query.code,request.query.error);return reply.type('text/html').send('<!doctype html><title>Connected · Horizon</title><h1>Connector connected</h1><p>You can close this tab and return to Horizon.</p>');}
  catch{return reply.code(400).type('text/html').send('<!doctype html><title>Connection failed · Horizon</title><h1>Authorization could not be completed</h1><p>Return to Horizon to see the connection status and try again.</p>');}
 });
 app.addHook('onReady',()=>{void manager.restore();});app.addHook('onClose',async()=>manager.close());return manager;
}
