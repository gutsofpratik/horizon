export interface McpCandidate {
 name:string;
 url:string;
 authMode:'oauth'|'bearer'|'none';
 headers?:Record<string,string>;
}

export interface OAuthProviderSpec {
 id:string;
 name:string;
 domain:string;
 category:string;
 dcrSupported:boolean;
 requiresClientCredentials:boolean;
 consoleUrl:string;
 apps:string[];
 notes:string;
 defaultScopes?:{id:string;label:string}[];
}

export const GOOGLE_DEFAULT_SCOPES=[
 {id:'https://www.googleapis.com/auth/gmail.modify',label:'Gmail (read, draft, send & manage email)'},
 {id:'https://www.googleapis.com/auth/calendar',label:'Google Calendar (events & availability)'},
 {id:'https://www.googleapis.com/auth/drive',label:'Google Drive (search, read & manage files)'},
 {id:'https://www.googleapis.com/auth/documents',label:'Google Docs (read & edit documents)'},
 {id:'https://www.googleapis.com/auth/spreadsheets',label:'Google Sheets (read & edit spreadsheets)'},
 {id:'https://www.googleapis.com/auth/presentations',label:'Google Slides (presentations)'},
 {id:'https://www.googleapis.com/auth/bigquery',label:'Google Cloud BigQuery'},
 {id:'https://www.googleapis.com/auth/cloud-platform',label:'Google Cloud Platform (AlloyDB, Cloud SQL, Firestore, Spanner, Dataproc, Dataplex)'}
];

export const OAUTH_PROVIDER_REGISTRY:OAuthProviderSpec[]=[
 {
  id:'google',
  name:'Google (Workspace & Google Cloud)',
  domain:'google.com',
  category:'Google',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://console.cloud.google.com/apis/credentials',
  apps:['Gmail','Google Calendar','Google Drive','Google Docs','Google Sheets','Google Slides','Google Cloud'],
  notes:'Create an OAuth 2.0 Web Application Client ID in Google Cloud Console, enable Gmail, Calendar, Drive, Docs, Sheets, Slides & BigQuery APIs, and add the Redirect URI below.',
  defaultScopes:GOOGLE_DEFAULT_SCOPES
 },
 {
  id:'github',
  name:'GitHub',
  domain:'github.com',
  category:'Developer Tools',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://github.com/settings/developers',
  apps:['GitHub'],
  notes:'Register a GitHub OAuth App with the Redirect URI below (or save a GitHub Personal Access Token).'
 },
 {
  id:'slack',
  name:'Slack',
  domain:'slack.com',
  category:'Productivity',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://api.slack.com/apps',
  apps:['Slack'],
  notes:'Add your Slack App Client ID & Secret with the Redirect URI under OAuth & Permissions.'
 },
 {
  id:'stripe',
  name:'Stripe',
  domain:'stripe.com',
  category:'Business & Tools',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://dashboard.stripe.com/apikeys',
  apps:['Stripe'],
  notes:'Enter your Stripe Connect OAuth Client ID / Secret or a Stripe Restricted API Key.'
 },
 {
  id:'figma',
  name:'Figma',
  domain:'figma.com',
  category:'Creativity & Design',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://www.figma.com/developers/apps',
  apps:['Figma'],
  notes:'Register a Figma OAuth app or use a Figma Personal Access Token.'
 },
 {
  id:'asana',
  name:'Asana',
  domain:'asana.com',
  category:'Productivity',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://app.asana.com/0/my-apps',
  apps:['Asana'],
  notes:'Create an Asana OAuth application with the Redirect URI below.'
 },
 {
  id:'box',
  name:'Box',
  domain:'box.com',
  category:'Productivity',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://app.box.com/developers/console',
  apps:['Box'],
  notes:'Create a Custom OAuth 2.0 App in Box Developer Console and add the Redirect URI.'
 },
 {
  id:'hubspot',
  name:'HubSpot',
  domain:'hubspot.com',
  category:'Business & Tools',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://developers.hubspot.com/',
  apps:['HubSpot'],
  notes:'Add your HubSpot Public/OAuth App Client ID & Secret or Private App token.'
 },
 {
  id:'airtable',
  name:'Airtable',
  domain:'airtable.com',
  category:'Productivity',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://airtable.com/create/oauth',
  apps:['Airtable'],
  notes:'Register an Airtable OAuth integration with the Redirect URI below.'
 },
 {
  id:'monday',
  name:'monday.com',
  domain:'monday.com',
  category:'Business & Tools',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://monday.com/developers/apps',
  apps:['monday.com'],
  notes:'Register your monday.com OAuth app credentials or API token.'
 },
 {
  id:'grafana',
  name:'Grafana',
  domain:'grafana.com',
  category:'Security & Monitoring',
  dcrSupported:false,
  requiresClientCredentials:true,
  consoleUrl:'https://grafana.com/docs/',
  apps:['Grafana'],
  notes:'Enter Grafana service account token or OAuth client credentials.'
 },
 {
  id:'linear',
  name:'Linear',
  domain:'linear.app',
  category:'Productivity',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://linear.app/settings/api',
  apps:['Linear'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'notion',
  name:'Notion',
  domain:'notion.so',
  category:'Productivity',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://www.notion.so/profile/integrations',
  apps:['Notion'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'sentry',
  name:'Sentry',
  domain:'sentry.io',
  category:'Security & Monitoring',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://sentry.io/settings/account/api/',
  apps:['Sentry'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'supabase',
  name:'Supabase',
  domain:'supabase.com',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://supabase.com/dashboard/account/tokens',
  apps:['Supabase'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'vercel',
  name:'Vercel',
  domain:'vercel.com',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://vercel.com/account/tokens',
  apps:['Vercel'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'cloudflare',
  name:'Cloudflare',
  domain:'cloudflare.com',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://dash.cloudflare.com/profile/api-tokens',
  apps:['Cloudflare'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'atlassian',
  name:'Atlassian',
  domain:'atlassian.com',
  category:'Productivity',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://developer.atlassian.com/console/myapps/',
  apps:['Atlassian'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'canva',
  name:'Canva',
  domain:'canva.com',
  category:'Creativity & Design',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://www.canva.com/developers/',
  apps:['Canva'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'clickup',
  name:'ClickUp',
  domain:'clickup.com',
  category:'Productivity',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://app.clickup.com/settings/apps',
  apps:['ClickUp'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'postman',
  name:'Postman',
  domain:'postman.com',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://go.postman.co/settings/me/api-keys',
  apps:['Postman'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'posthog',
  name:'PostHog',
  domain:'posthog.com',
  category:'Business & Tools',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://app.posthog.com/settings/user-api-keys',
  apps:['PostHog'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'neon',
  name:'Neon',
  domain:'neon.tech',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://console.neon.tech/app/settings/api-keys',
  apps:['Neon'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'prisma',
  name:'Prisma',
  domain:'prisma.io',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://console.prisma.io/',
  apps:['Prisma'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'paypal',
  name:'PayPal',
  domain:'paypal.com',
  category:'Business & Tools',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://developer.paypal.com/dashboard/',
  apps:['PayPal'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'intercom',
  name:'Intercom',
  domain:'intercom.com',
  category:'Business & Tools',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://developers.intercom.com/',
  apps:['Intercom'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'datadog',
  name:'Datadog',
  domain:'datadoghq.com',
  category:'Security & Monitoring',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://app.datadoghq.com/organization-settings/application-keys',
  apps:['Datadog'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'amplitude',
  name:'Amplitude',
  domain:'amplitude.com',
  category:'Security & Monitoring',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://amplitude.com/',
  apps:['Amplitude'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'honeycomb',
  name:'Honeycomb',
  domain:'honeycomb.io',
  category:'Security & Monitoring',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://ui.honeycomb.io/account',
  apps:['Honeycomb'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'workos',
  name:'WorkOS',
  domain:'workos.com',
  category:'Security & Monitoring',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://dashboard.workos.com/',
  apps:['WorkOS'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'miro',
  name:'Miro',
  domain:'miro.com',
  category:'Productivity',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://miro.com/app/settings/user-profile/apps',
  apps:['Miro'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'render',
  name:'Render',
  domain:'render.com',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://dashboard.render.com/u/settings#api-keys',
  apps:['Render'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'sanity',
  name:'Sanity',
  domain:'sanity.io',
  category:'Database & Development',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://www.sanity.io/manage',
  apps:['Sanity'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 },
 {
  id:'tavily',
  name:'Tavily',
  domain:'tavily.com',
  category:'Business & Tools',
  dcrSupported:true,
  requiresClientCredentials:false,
  consoleUrl:'https://app.tavily.com/',
  apps:['Tavily'],
  notes:'Supports automatic OAuth 2.1 registration when connecting directly from Apps.'
 }
];

export const BUILTIN_HORIZON_APPS=[
 {
  id:'horizon:google-docs',
  slug:'google-docs',
  name:'Google Docs',
  description:'Create, read, summarize, and edit Google Docs documents directly with your connected Google account.',
  category:'Google',
  author:{name:'Google LLC'},
  homepage:'https://docs.google.com',
  sourceUrl:'https://docsmcp.googleapis.com/mcp/v1',
  sourceFamily:'Horizon Google Apps',
  available:true
 },
 {
  id:'horizon:google-sheets',
  slug:'google-sheets',
  name:'Google Sheets',
  description:'Read ranges, analyze tables, update cells, and manage spreadsheets in Google Sheets.',
  category:'Google',
  author:{name:'Google LLC'},
  homepage:'https://sheets.google.com',
  sourceUrl:'https://sheetsmcp.googleapis.com/mcp/v1',
  sourceFamily:'Horizon Google Apps',
  available:true
 },
 {
  id:'horizon:google-slides',
  slug:'google-slides',
  name:'Google Slides',
  description:'Read slide decks, generate presentation content, and update slides in Google Slides.',
  category:'Google',
  author:{name:'Google LLC'},
  homepage:'https://slides.google.com',
  sourceUrl:'https://slidesmcp.googleapis.com/mcp/v1',
  sourceFamily:'Horizon Google Apps',
  available:true
 }
];

export function isGoogleMcpUrl(url:string){
 try{
  const host=new URL(url).hostname.toLowerCase();
  return host==='googleapis.com'||host.endsWith('.googleapis.com');
 }catch{return false;}
}

export function providerKeyForUrl(url:string):string|undefined{
 try{
  const host=new URL(url).hostname.toLowerCase();
  if(isGoogleMcpUrl(url))return 'google';
  if(host.includes('github'))return 'github';
  if(host.includes('slack.com'))return 'slack';
  if(host.includes('stripe.com'))return 'stripe';
  if(host.includes('figma.com'))return 'figma';
  if(host.includes('asana.com'))return 'asana';
  if(host.includes('box.com'))return 'box';
  if(host.includes('hubspot.com'))return 'hubspot';
  if(host.includes('airtable.com'))return 'airtable';
  if(host.includes('monday.com'))return 'monday';
  if(host.includes('grafana.com'))return 'grafana';
  if(host.includes('linear.app'))return 'linear';
  if(host.includes('notion.so')||host.includes('notion.com'))return 'notion';
  if(host.includes('sentry.dev')||host.includes('sentry.io'))return 'sentry';
  if(host.includes('supabase.com'))return 'supabase';
  if(host.includes('vercel.com'))return 'vercel';
  if(host.includes('cloudflare.com'))return 'cloudflare';
  if(host.includes('atlassian.com'))return 'atlassian';
  if(host.includes('canva.com'))return 'canva';
  if(host.includes('clickup.com'))return 'clickup';
  if(host.includes('postman.com'))return 'postman';
  if(host.includes('posthog.com'))return 'posthog';
  if(host.includes('neon.tech'))return 'neon';
  if(host.includes('prisma.io'))return 'prisma';
  if(host.includes('paypal.com'))return 'paypal';
  if(host.includes('intercom.com'))return 'intercom';
  if(host.includes('datadoghq.com'))return 'datadog';
  if(host.includes('amplitude.com'))return 'amplitude';
  if(host.includes('honeycomb.io'))return 'honeycomb';
  if(host.includes('workos.com'))return 'workos';
  if(host.includes('miro.com'))return 'miro';
  if(host.includes('render.com'))return 'render';
  if(host.includes('sanity.io'))return 'sanity';
  if(host.includes('tavily.com'))return 'tavily';
  if(host.includes('zapier.com'))return 'zapier';
 }catch{}
 return undefined;
}

const NON_SERVER_KEYS=new Set(['$schema','version','description','metadata','apps']);

export const BUILTIN_APP_MCP_DEFAULTS:Record<string,McpCandidate>={
 gmail:{name:'Gmail',url:'https://gmailmcp.googleapis.com/mcp/v1',authMode:'oauth'},
 'google-calendar':{name:'Google Calendar',url:'https://calendarmcp.googleapis.com/mcp/v1',authMode:'oauth'},
 'google-drive':{name:'Google Drive',url:'https://drivemcp.googleapis.com/mcp/v1',authMode:'oauth'},
 'google-docs':{name:'Google Docs',url:'https://docsmcp.googleapis.com/mcp/v1',authMode:'oauth'},
 'google-sheets':{name:'Google Sheets',url:'https://sheetsmcp.googleapis.com/mcp/v1',authMode:'oauth'},
 'google-slides':{name:'Google Slides',url:'https://slidesmcp.googleapis.com/mcp/v1',authMode:'oauth'},
 bigquery:{name:'BigQuery',url:'https://bigquery.googleapis.com/mcp',authMode:'oauth'},
 'bigquery-data-analytics':{name:'BigQuery',url:'https://bigquery.googleapis.com/mcp',authMode:'oauth'},
 linear:{name:'Linear',url:'https://mcp.linear.app/mcp',authMode:'oauth'},
 notion:{name:'Notion',url:'https://mcp.notion.com/mcp',authMode:'oauth'},
 figma:{name:'Figma',url:'https://mcp.figma.com/mcp',authMode:'oauth'},
 canva:{name:'Canva',url:'https://mcp.canva.com/mcp',authMode:'oauth'},
 stripe:{name:'Stripe',url:'https://mcp.stripe.com',authMode:'oauth'},
 sentry:{name:'Sentry',url:'https://mcp.sentry.dev/mcp',authMode:'oauth'},
 'sentry-cli':{name:'Sentry',url:'https://mcp.sentry.dev/mcp',authMode:'oauth'},
 supabase:{name:'Supabase',url:'https://mcp.supabase.com/mcp',authMode:'oauth'},
 vercel:{name:'Vercel',url:'https://mcp.vercel.com',authMode:'oauth'},
 cloudflare:{name:'Cloudflare',url:'https://mcp.cloudflare.com/mcp',authMode:'oauth'},
 atlassian:{name:'Atlassian',url:'https://mcp.atlassian.com/v2/mcp',authMode:'oauth'},
 'atlassian-rovo':{name:'Atlassian',url:'https://mcp.atlassian.com/v2/mcp',authMode:'oauth'},
 asana:{name:'Asana',url:'https://mcp.asana.com/v2/mcp',authMode:'oauth'},
 slack:{name:'Slack',url:'https://mcp.slack.com/mcp',authMode:'oauth'},
 github:{name:'GitHub',url:'https://api.githubcopilot.com/mcp/',authMode:'bearer'},
 gitlab:{name:'GitLab',url:'https://gitlab.com/api/v4/mcp',authMode:'oauth'},
 airtable:{name:'Airtable',url:'https://mcp.airtable.com/mcp',authMode:'oauth'},
 intercom:{name:'Intercom',url:'https://mcp.intercom.com/mcp',authMode:'oauth'},
 monday:{name:'monday.com',url:'https://mcp.monday.com/mcp',authMode:'oauth'},
 'monday-crm':{name:'monday.com',url:'https://mcp.monday.com/mcp',authMode:'oauth'},
 'monday-com':{name:'monday.com',url:'https://mcp.monday.com/mcp',authMode:'oauth'},
 hubspot:{name:'HubSpot',url:'https://mcp.hubspot.com/anthropic',authMode:'oauth'},
 'hubspot-sales':{name:'HubSpot',url:'https://mcp.hubspot.com/anthropic',authMode:'oauth'},
 posthog:{name:'PostHog',url:'https://mcp.posthog.com/mcp',authMode:'oauth'},
 mixpanel:{name:'Mixpanel',url:'https://mcp.mixpanel.com/mcp',authMode:'oauth'},
 'mixpanel-headless':{name:'Mixpanel',url:'https://mcp.mixpanel.com/mcp',authMode:'oauth'},
 grafana:{name:'Grafana',url:'https://mcp.grafana.com/mcp',authMode:'oauth'},
 'grafana-cloud-mcp':{name:'Grafana',url:'https://mcp.grafana.com/mcp',authMode:'oauth'},
 'grafana-mcp':{name:'Grafana',url:'https://mcp.grafana.com/mcp',authMode:'oauth'},
 postman:{name:'Postman',url:'https://mcp.postman.com/mcp',authMode:'oauth'},
 neon:{name:'Neon',url:'https://mcp.neon.tech/mcp',authMode:'oauth'},
 prisma:{name:'Prisma',url:'https://mcp.prisma.io/mcp',authMode:'oauth'},
 paypal:{name:'PayPal',url:'https://mcp.paypal.com/mcp',authMode:'oauth'},
 clickup:{name:'ClickUp',url:'https://mcp.clickup.com/mcp',authMode:'oauth'},
 box:{name:'Box',url:'https://mcp.box.com',authMode:'oauth'},
 'netlify-skills':{name:'Netlify',url:'https://netlify-mcp.netlify.app/mcp',authMode:'oauth'},
 netlify:{name:'Netlify',url:'https://netlify-mcp.netlify.app/mcp',authMode:'oauth'},
 'huggingface-skills':{name:'Hugging Face',url:'https://huggingface.co/mcp',authMode:'none'},
 huggingface:{name:'Hugging Face',url:'https://huggingface.co/mcp',authMode:'none'},
 context7:{name:'Context7',url:'https://mcp.context7.com/mcp',authMode:'none'},
 exa:{name:'Exa',url:'https://mcp.exa.ai/mcp',authMode:'none'},
 firecrawl:{name:'Firecrawl',url:'https://mcp.firecrawl.dev/mcp',authMode:'none'},
 tavily:{name:'Tavily',url:'https://mcp.tavily.com/mcp',authMode:'oauth'},
 render:{name:'Render',url:'https://mcp.render.com/mcp',authMode:'oauth'},
 sanity:{name:'Sanity',url:'https://mcp.sanity.io',authMode:'oauth'},
 miro:{name:'Miro',url:'https://mcp.miro.com/mcp',authMode:'oauth'},
 datadog:{name:'Datadog',url:'https://mcp.datadoghq.com/api/unstable/mcp-server/mcp',authMode:'oauth'},
 'datadog-preview':{name:'Datadog',url:'https://mcp.datadoghq.com/api/unstable/mcp-server/mcp',authMode:'oauth'},
 workos:{name:'WorkOS',url:'https://mcp.workos.com/mcp',authMode:'oauth'},
 amplitude:{name:'Amplitude',url:'https://mcp.amplitude.com/mcp',authMode:'oauth'},
 honeycomb:{name:'Honeycomb',url:'https://mcp.honeycomb.io/mcp',authMode:'oauth'},
 zapier:{name:'Zapier',url:'https://mcp.zapier.com/api/mcp/mcp',authMode:'bearer'},
 'google-cloud':{name:'Google Cloud BigQuery',url:'https://bigquery.googleapis.com/mcp',authMode:'oauth'},
 alloydb:{name:'AlloyDB',url:'https://alloydb.googleapis.com/mcp',authMode:'oauth'},
 'alloydb-omni':{name:'AlloyDB',url:'https://alloydb.googleapis.com/mcp',authMode:'oauth'},
 'cloud-sql-postgresql':{name:'Cloud SQL',url:'https://sqladmin.googleapis.com/mcp',authMode:'oauth'},
 'cloud-sql-mysql':{name:'Cloud SQL',url:'https://sqladmin.googleapis.com/mcp',authMode:'oauth'},
 'cloud-sql-sqlserver':{name:'Cloud SQL',url:'https://sqladmin.googleapis.com/mcp',authMode:'oauth'},
 spanner:{name:'Cloud Spanner',url:'https://spanner.googleapis.com/mcp',authMode:'oauth'},
 dataproc:{name:'Dataproc',url:'https://dataproc.googleapis.com/mcp',authMode:'oauth'},
 'firestore-native':{name:'Firestore',url:'https://firestore.googleapis.com/mcp',authMode:'oauth'},
 'google-cloud-storage':{name:'Google Cloud BigQuery',url:'https://bigquery.googleapis.com/mcp',authMode:'oauth'},
 'knowledge-catalog':{name:'Dataplex / Knowledge Catalog',url:'https://dataplex.googleapis.com/mcp',authMode:'oauth'},
 looker:{name:'Google Cloud BigQuery',url:'https://bigquery.googleapis.com/mcp',authMode:'oauth'},
 'data-agent-kit':{name:'Google Cloud BigQuery',url:'https://bigquery.googleapis.com/mcp',authMode:'oauth'}
};

function sanitizeStaticHeaders(headers:any):{authMode:'oauth'|'bearer';staticHeaders?:Record<string,string>}{
 if(!headers||typeof headers!=='object'||Array.isArray(headers))return {authMode:'oauth'};
 let isBearer=false;
 const staticHeaders:Record<string,string>={};
 for(const [k,v] of Object.entries(headers)){
  const val=String(v??'');
  if(/^authorization$/i.test(k)||/api[-_]?key|token|secret/i.test(k)||/\$\{[^}]+\}/.test(val)){
   isBearer=true;
  }else if(val){
   staticHeaders[k]=val;
  }
 }
 return {
  authMode:isBearer?'bearer':'oauth',
  ...(Object.keys(staticHeaders).length?{staticHeaders}:{})
 };
}

export function extractMcpCandidatesFromConfig(raw:any):{candidates:McpCandidate[];adapterNames:string[]}{
 const candidates:McpCandidate[]=[];
 const adapterNames:string[]=[];
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {candidates,adapterNames};
 const servers=raw.mcpServers&&typeof raw.mcpServers==='object'&&!Array.isArray(raw.mcpServers)?raw.mcpServers:raw;
 for(const [name,value] of Object.entries(servers) as [string,any][]){
  if(NON_SERVER_KEYS.has(name)||!value||typeof value!=='object'||Array.isArray(value))continue;
  if(typeof value.url==='string'&&/^https:\/\//.test(value.url)&&!/[${}]/.test(value.url)){
   try{
    const parsed=new URL(value.url);
    if(parsed.username||parsed.password)continue;
    const {authMode,staticHeaders}=sanitizeStaticHeaders(value.headers);
    candidates.push({name,url:parsed.href,authMode,headers:staticHeaders});
   }catch{
    adapterNames.push(name);
   }
  }else if(value.command||value.url||value.type){
   adapterNames.push(name);
  }
 }
 return {candidates,adapterNames};
}

export async function collectPluginMcpCandidates(
 readRel:(relPath:string)=>Promise<string|undefined>,
 appKeyCandidates:string[]
):Promise<{candidates:McpCandidate[];adapterNames:string[]}>{
 const allCandidates:McpCandidate[]=[];
 const seenUrls=new Set<string>();
 const adapterNames=new Set<string>();

 const pushConfig=(rawObj:any)=>{
  const {candidates,adapterNames:adapters}=extractMcpCandidatesFromConfig(rawObj);
  for(const c of candidates){
   if(seenUrls.has(c.url))continue;
   seenUrls.add(c.url);
   allCandidates.push(c);
  }
  for(const a of adapters)adapterNames.add(a);
 };

 try{
  const manifestText=await readRel('.claude-plugin/plugin.json');
  if(manifestText){
   const manifest=JSON.parse(manifestText);
   const mcpField=manifest?.mcpServers;
   if(mcpField&&typeof mcpField==='object'&&!Array.isArray(mcpField)){
    pushConfig({mcpServers:mcpField});
   }else{
    const paths=typeof mcpField==='string'?[mcpField]:Array.isArray(mcpField)?mcpField.filter((x:any)=>typeof x==='string'):[];
    for(const rel of paths){
     const normalized=rel.replace(/^\.\//,'');
     const content=await readRel(normalized);
     if(content)try{pushConfig(JSON.parse(content));}catch{}
    }
   }
  }
 }catch{}

 for(const mcpPath of ['.mcp.json','.claude-plugin/.mcp.json']){
  try{
   const text=await readRel(mcpPath);
   if(text)pushConfig(JSON.parse(text));
  }catch{}
 }

 if(!allCandidates.length){
  for(const rawKey of appKeyCandidates){
   const key=String(rawKey??'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
   const preset=BUILTIN_APP_MCP_DEFAULTS[key];
   if(preset&&!seenUrls.has(preset.url)){
    seenUrls.add(preset.url);
    allCandidates.push(preset);
    break;
   }
  }
 }

 return {
  candidates:allCandidates,
  adapterNames:allCandidates.length?[]:[...adapterNames]
 };
}
