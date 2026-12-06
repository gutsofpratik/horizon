import {AddPackageMenu} from './AddPackageMenu';
import {ChoiceSelect} from '../settings/ChoiceSelect';
import {useEffect,useRef,useState} from 'react';
import {Puzzle,Search,RefreshCw,X,Download,Trash2,Plug,CheckCircle2,Wrench,BookOpen,KeyRound} from 'lucide-react';
import {api} from '../app/api';
import {openConnectorAuthorization} from '../app/ConnectorsView';

const CATEGORIES=['Google','AI Tools','Business & Tools','Creativity & Design','Database & Development','Productivity','Security & Monitoring'] as const;

const DOMAIN_MAP:[RegExp,string][]=[
 [/\bgmail\b/,'mail.google.com'],
 [/google[-_ ]?drive/,'drive.google.com'],
 [/google[-_ ]?docs/,'docs.google.com'],
 [/google[-_ ]?sheets/,'sheets.google.com'],
 [/google[-_ ]?slides/,'slides.google.com'],
 [/google[-_ ]?calendar/,'calendar.google.com'],
 [/outlook/,'outlook.live.com'],
 [/\bteams\b/,'teams.microsoft.com'],
 [/sharepoint/,'sharepoint.com'],
 [/dropbox/,'dropbox.com'],
 [/circleci/,'circleci.com'],
 [/spotify/,'spotify.com'],
 [/\bshopify\b|liquid-lsp|liquid-skills/,'shopify.com'],
 [/stripe/,'stripe.com'],
 [/slack/,'slack.com'],
 [/linear/,'linear.app'],
 [/notion/,'notion.so'],
 [/figma/,'figma.com'],
 [/canva/,'canva.com'],
 [/adobe/,'adobe.com'],
 [/airtable/,'airtable.com'],
 [/airwallex/,'airwallex.com'],
 [/aiven/,'aiven.io'],
 [/alloydb|bigquery|cloud-sql|dataproc|firestore|spanner|knowledge-catalog|google cloud/,'cloud.google.com'],
 [/altimate/,'altimate.ai'],
 [/amplitude/,'amplitude.com'],
 [/apollo-skills|apollo graphql/,'apollographql.com'],
 [/\bapollo\b/,'apollo.io'],
 [/appwrite/,'appwrite.io'],
 [/asana/,'asana.com'],
 [/astronomer|^data(-engineering)?$/,'astronomer.io'],
 [/atlan/,'atlan.com'],
 [/atlassian|jira|confluence|bitbucket|forge-skills/,'atlassian.com'],
 [/auth0/,'auth0.com'],
 [/aws|amazon|sagemaker/,'aws.amazon.com'],
 [/azure/,'azure.microsoft.com'],
 [/base44/,'base44.com'],
 [/bigdata/,'bigdata.com'],
 [/blackrock/,'blackrock.com'],
 [/boltz/,'boltz.bio'],
 [/\bbox\b/,'box.com'],
 [/brightdata/,'brightdata.com'],
 [/browser-use/,'browser-use.com'],
 [/buildkite/,'buildkite.com'],
 [/carbone/,'carbone.io'],
 [/carta/,'carta.com'],
 [/catalyst|zoho/,'zoho.com'],
 [/chatcut/,'chatcut.io'],
 [/chrome|modern-web-guidance/,'google.com'],
 [/circleback/,'circleback.ai'],
 [/\bcircle\b/,'circle.com'],
 [/ckeditor/,'ckeditor.com'],
 [/clay/,'clay.com'],
 [/clickhouse/,'clickhouse.com'],
 [/clickup/,'clickup.com'],
 [/cloudflare/,'cloudflare.com'],
 [/cloudinary/,'cloudinary.com'],
 [/cockroach/,'cockroachlabs.com'],
 [/coderabbit/,'coderabbit.ai'],
 [/consensus/,'consensus.app'],
 [/context7/,'context7.com'],
 [/convex/,'convex.dev'],
 [/coursera/,'coursera.org'],
 [/crowdstrike/,'crowdstrike.com'],
 [/csharp/,'dotnet.microsoft.com'],
 [/databricks/,'databricks.com'],
 [/datadog/,'datadoghq.com'],
 [/dataverse|microsoft/,'microsoft.com'],
 [/deepeval/,'confident-ai.com'],
 [/discord/,'discord.com'],
 [/docker/,'docker.com'],
 [/dynatrace/,'dynatrace.com'],
 [/endor|ai-plugins/,'endorlabs.com'],
 [/expo/,'expo.dev'],
 [/fastly/,'fastly.com'],
 [/fiftyone/,'voxel51.com'],
 [/firebase/,'firebase.google.com'],
 [/firecrawl/,'firecrawl.dev'],
 [/gitkraken/,'gitkraken.com'],
 [/gitlab/,'gitlab.com'],
 [/^github\b|\bgithub\b/,'github.com'],
 [/gopls/,'go.dev'],
 [/grafana/,'grafana.com'],
 [/granola/,'granola.ai'],
 [/higgsfield/,'higgsfield.ai'],
 [/hostinger/,'hostinger.com'],
 [/hubspot/,'hubspot.com'],
 [/huggingface/,'huggingface.co'],
 [/hyperframes|heygen/,'heygen.com'],
 [/idmp|tdengine/,'tdengine.com'],
 [/intercom/,'intercom.com'],
 [/quickbooks|intuit/,'quickbooks.intuit.com'],
 [/jdtls/,'java.com'],
 [/kotlin/,'kotlinlang.org'],
 [/langfuse/,'langfuse.com'],
 [/laravel/,'laravel.com'],
 [/logfire|pydantic/,'pydantic.dev'],
 [/looker/,'looker.com'],
 [/lovable/,'lovable.dev'],
 [/lua-lsp/,'lua.org'],
 [/magicpath/,'magicpath.ai'],
 [/mapbox/,'mapbox.com'],
 [/mattpocock/,'totaltypescript.com'],
 [/mercadopago/,'mercadopago.com'],
 [/mixpanel/,'mixpanel.com'],
 [/monday/,'monday.com'],
 [/mongodb/,'mongodb.com'],
 [/neon/,'neon.tech'],
 [/netlify/,'netlify.com'],
 [/netsuite|oracle/,'oracle.com'],
 [/nightvision/,'nightvision.security'],
 [/nimble/,'nimbleway.com'],
 [/nvidia/,'nvidia.com'],
 [/pagerduty/,'pagerduty.com'],
 [/pendo|setup-.*analytics/,'pendo.io'],
 [/php-lsp/,'php.net'],
 [/pinecone/,'pinecone.io'],
 [/playwright/,'playwright.dev'],
 [/posthog/,'posthog.com'],
 [/postiz/,'postiz.com'],
 [/postgres/,'postgresql.org'],
 [/postman/,'postman.com'],
 [/prisma/,'prisma.io'],
 [/pyright/,'python.org'],
 [/qodo/,'qodo.ai'],
 [/redis/,'redis.io'],
 [/remotion/,'remotion.dev'],
 [/resend/,'resend.com'],
 [/ruby-lsp/,'ruby-lang.org'],
 [/rust-analyzer/,'rust-lang.org'],
 [/salesforce|agentforce/,'salesforce.com'],
 [/sap|ui5|cds-mcp|ui-theme-designer/,'sap.com'],
 [/scandit/,'scandit.com'],
 [/semgrep/,'semgrep.dev'],
 [/sentry/,'sentry.io'],
 [/servicenow/,'servicenow.com'],
 [/shippo/,'goshippo.com'],
 [/snowflake/,'snowflake.com'],
 [/sonarqube/,'sonarsource.com'],
 [/sonatype/,'sonatype.com'],
 [/sourcegraph/,'sourcegraph.com'],
 [/stackhawk/,'stackhawk.com'],
 [/confluent|streaming-skills/,'confluent.io'],
 [/sumup/,'sumup.com'],
 [/supabase/,'supabase.com'],
 [/superdesign/,'superdesign.dev'],
 [/swift-lsp/,'swift.org'],
 [/synthflow/,'synthflow.ai'],
 [/tavily/,'tavily.com'],
 [/teamcity/,'jetbrains.com'],
 [/telegram/,'telegram.org'],
 [/temporal/,'temporal.io'],
 [/terraform/,'terraform.io'],
 [/together/,'together.ai'],
 [/twilio/,'twilio.com'],
 [/typescript/,'typescriptlang.org'],
 [/unity/,'unity.com'],
 [/unreal/,'unrealengine.com'],
 [/valtown/,'val.town'],
 [/vanguard/,'vanguard.com'],
 [/vanta/,'vanta.com'],
 [/vercel/,'vercel.com'],
 [/windsor/,'windsor.ai'],
 [/wingspan/,'wingspan.com'],
 [/wix/,'wix.com'],
 [/wordpress/,'wordpress.com'],
 [/workos/,'workos.com'],
 [/youdotcom/,'you.com'],
 [/zapier/,'zapier.com'],
 [/zilliz/,'zilliz.com'],
 [/zocks/,'zocks.io'],
 [/zoominfo/,'zoominfo.com'],
 [/\bzoom\b/,'zoom.us'],
 [/zotero/,'zotero.org'],
 [/zscaler/,'zscaler.com'],
 [/zyte/,'zyte.com'],
 [/activecampaign/,'activecampaign.com'],
 [/aikido/,'aikido.dev'],
 [/\bamd\b/,'amd.com'],
 [/imessage/,'apple.com'],
 [/clangd/,'llvm.org'],
 [/claude|anthropic|agent-sdk-dev|code-modernization|code-review|code-simplifier|commit-commands|explanatory-output-style|fakechat|feature-dev|frontend-design|hookify|learning-output-style|math-olympiad|math-proof|mcp-server-dev|mcp-tunnels|playground|plugin-dev|pr-review-toolkit|project-artifact|ralph-loop|receipts|security-guidance|session-report|skill-creator/,'claude.ai'],
 [/codex-security|openai|build-ios-apps|build-macos-apps|build-web-apps|build-web-data-visualization|creative-production|data-analytics|game-studio|plugin-eval|minimal plugin|multi skill plugin|product-design|test-android-apps|public-equity-investing|life-science-research|ngs-analysis/,'openai.com']
];

const GITHUB_ORG_ICONS:Record<string,string>={
 serena:'oraios',
 'atomic-agents':'BrainBlend-AI',
 remember:'Digital-Process-Tools',
 superpowers:'obra'
};

type GroupRule=[RegExp,string,string,(typeof CATEGORIES)[number]?];
const APP_GROUP_RULES:GroupRule[]=[
 [/^alloydb|^bigquery|^cloud-sql-|^data-agent-kit$|^dataproc$|^firestore-native$|^google-cloud-storage$|^knowledge-catalog$|^looker$|^spanner$/,'google-cloud','Google Cloud','Google'],
 [/^(?:agent-sdk-dev|claude-code-setup|claude-md-management|claude-security|code-modernization|code-review|code-simplifier|commit-commands|cwc-makers|explanatory-output-style|fakechat|feature-dev|frontend-design|hookify|learning-output-style|math-olympiad|math-proof|mcp-apps|mcp-server-dev|mcp-tunnels|playground|plugin-dev|pr-review-toolkit|project-artifact|ralph-loop|receipts|remember|security-guidance|session-report|skill-creator)$/,'claude','Claude','AI Tools'],
 [/^(?:build-ios-apps|build-macos-apps|build-web-apps|build-web-data-visualization|codex-security|creative-production|data-analytics|game-studio|openai-ads-conversions|openai-developers|plugin-eval|minimal-plugin|multi-skill-plugin|product-design|public-equity-investing|test-android-apps)$/,'openai','OpenAI','AI Tools'],
 [/^huggingface-skills$/,'huggingface','Hugging Face','AI Tools'],
 [/^togetherai-skills$/,'togetherai','Together AI','AI Tools'],
 [/^pydantic-ai$/,'pydantic-ai','Pydantic AI','AI Tools'],
 [/^atomic-agents$/,'atomic-agents','Atomic Agents','AI Tools'],
 [/^deepeval$/,'deepeval','DeepEval','AI Tools'],
 [/^context7$/,'context7','Context7','AI Tools'],
 [/^youdotcom-agent-skills$/,'youdotcom','You.com','AI Tools'],
 [/^chrome-devtools-mcp$/,'chrome-devtools','Chrome DevTools','Google'],
 [/^modern-web-guidance$/,'chrome-web-guidance','Chrome Web Guidance','Google'],
 [/^firebase$/,'firebase','Firebase','Google'],
 [/^adobe/,'adobe','Adobe','Creativity & Design'],
 [/^airtable$/,'airtable','Airtable','Productivity'],
 [/^airwallex/,'airwallex','Airwallex','Business & Tools'],
 [/^amazon-location-service$|^aws-|^databases-on-aws$|^deploy-on-aws$|^migration-to-aws$|^sagemaker-ai$/,'aws','AWS','Database & Development'],
 [/^amazon-selling-partner$/,'amazon-selling-partner','Amazon Selling Partner','Business & Tools'],
 [/^apollo$/,'apollo','Apollo','Business & Tools'],
 [/^apollo-skills$/,'apollo-graphql','Apollo GraphQL','Database & Development'],
 [/^astronomer-data-agents$|^data$|^data-engineering$/,'astronomer','Astronomer','Database & Development'],
 [/^atlassian|^forge-skills$/,'atlassian','Atlassian','Productivity'],
 [/^azure/,'azure','Azure','Database & Development'],
 [/^boltz/,'boltz','Boltz','Database & Development'],
 [/^canva$/,'canva','Canva','Creativity & Design'],
 [/^carta-/,'carta','Carta','Business & Tools'],
 [/^chronograph-/,'chronograph','Chronograph','Business & Tools'],
 [/^clickhouse/,'clickhouse','ClickHouse','Database & Development'],
 [/^cloudflare$/,'cloudflare','Cloudflare','Database & Development'],
 [/^coderabbit$/,'coderabbit','CodeRabbit','Database & Development'],
 [/^crowdstrike-/,'crowdstrike','CrowdStrike Falcon','Security & Monitoring'],
 [/^datadog/,'datadog','Datadog','Security & Monitoring'],
 [/^dropbox$/,'dropbox','Dropbox','Productivity'],
 [/^expo$/,'expo','Expo','Database & Development'],
 [/^figma$/,'figma','Figma','Creativity & Design'],
 [/^github$/,'github','GitHub','Database & Development'],
 [/^grafana-/,'grafana','Grafana','Security & Monitoring'],
 [/^hyperframes/,'hyperframes','HeyGen HyperFrames','Creativity & Design'],
 [/^langfuse/,'langfuse','Langfuse','Security & Monitoring'],
 [/^linear$/,'linear','Linear','Productivity'],
 [/^lovable$/,'lovable','Lovable','Creativity & Design'],
 [/^monday/,'monday','monday.com','Business & Tools'],
 [/^mongodb/,'mongodb','MongoDB','Database & Development'],
 [/^netsuite-/,'netsuite','Oracle NetSuite','Business & Tools'],
 [/^notion$/,'notion','Notion','Productivity'],
 [/^nvidia/,'nvidia','NVIDIA','Database & Development'],
 [/^oracle(?:db|-ai-data)/,'oracle','Oracle','Database & Development'],
 [/^outlook-/,'outlook','Outlook','Productivity'],
 [/^pendo-|^setup-(?:mcp-)?agent-analytics$/,'pendo','Pendo','Business & Tools'],
 [/^posthog$/,'posthog','PostHog','Business & Tools'],
 [/^qodo/,'qodo','Qodo','Database & Development'],
 [/^(?:agentforce-adlc|salesforce-development)$/,'salesforce','Salesforce','Business & Tools'],
 [/^(?:sap-|cds-mcp$|ui5|ui-theme-designer$)/,'sap','SAP','Business & Tools'],
 [/^sentry/,'sentry','Sentry','Security & Monitoring'],
 [/^(?:shopify|liquid-)/,'shopify','Shopify','Business & Tools'],
 [/^slack$/,'slack','Slack','Productivity'],
 [/^(?:save-to-spotify|spotify-ads-api)$/,'spotify','Spotify','Business & Tools'],
 [/^stackhawk-/,'stackhawk','StackHawk','Security & Monitoring'],
 [/^stripe$/,'stripe','Stripe','Business & Tools'],
 [/^supabase$/,'supabase','Supabase','Database & Development'],
 [/^superpowers$/,'superpowers','Superpowers','AI Tools'],
 [/^twilio-/,'twilio','Twilio','Database & Development'],
 [/^vanta/,'vanta','Vanta','Security & Monitoring'],
 [/^vercel$/,'vercel','Vercel','Database & Development'],
 [/^zoom(?:-plugin)?$/,'zoom','Zoom','Productivity']
];

function extractSlug(item:any):string{
 const raw=item.slug||(typeof item.id==='string'&&item.id.includes(':')?item.id.split('/').pop():item.id)||item.name||'';
 return String(raw).trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

function consolidateCategory(item:any):(typeof CATEGORIES)[number]{
 const raw=(item.category??'').toLowerCase();
 const slug=extractSlug(item);
 const text=`${slug} ${item.name??''} ${item.description??''}`.toLowerCase();
 const authorName=String(item.author?.name??item.author??'').toLowerCase();
 const hp=String(item.homepage??item.manifest?.homepage??'').toLowerCase();

 if(/^(?:gmail|google-calendar|google-drive|google-docs|google-sheets|google-slides|google-cloud-storage|alloydb|bigquery|cloud-sql|dataproc|firestore|spanner|looker|knowledge-catalog|chrome-devtools|firebase|modern-web-guidance|data-agent-kit)/.test(slug)||authorName==='google chrome'||(authorName==='google llc'&&slug!=='oracledb')||/workspace\.google\.com|firebase\.google\.com/.test(hp)){
  return 'Google';
 }

 if(/^(?:claude|openai|huggingface|togetherai|pydantic-ai|atomic-agents|deepeval|context7|youdotcom|superpowers)/.test(slug))return 'AI Tools';
 if(raw==='security'||raw==='monitoring'||/\b(security|monitoring|observability|auth0|vanta|semgrep|sonarqube|sonatype|sentry|datadog|langfuse|dynatrace|grafana|aikido|crowdstrike|nightvision|zscaler|stackhawk|workos|pagerduty|logfire|42crunch|endor|codex-security|crowdsec|honeycomb|rootly|incident-io|dash0|noibu|jfrog)\b/.test(text)){
  return 'Security & Monitoring';
 }
 if(raw==='design'||raw==='creativity'||/\b(creativ|design|figma|canva|adobe|cloudinary|superdesign|ui-theme|frontend-design|chatcut|higgsfield|hyperframes|heygen|remotion|playground|ckeditor|lovable)\b/.test(text)){
  return 'Creativity & Design';
 }
 if(raw==='finance'||raw==='business & operations'||raw==='location'||raw==='automation'||raw==='learning'||raw==='math'||/\b(stripe|paypal|mercadopago|sumup|airwallex|circle(?!ci|back)|carta|quickbooks|intuit|vanguard|blackrock|wingspan|public-equity|salesforce|agentforce|hubspot|monday|intercom|zendesk|zoominfo|apollo(?!-graphql|-skills)|clay|zocks|activecampaign|shopify|liquid-|shippo|sap\b|ui5|oracle|netsuite|servicenow|pendo|setup-.*analytics|windsor|postiz|spotify-ads|brightdata|firecrawl|nimble|tavily|zyte|bigdata|coursera|consensus|scandit|synthflow|wix|wordpress|mapbox|openai-ads|receipts|legalzoom|lusha|leadfeeder|hunter|vibe-prospecting|govtribe|amazon-selling-partner|chronograph|linq-alpha|revenuecat|pigment|posthog|mixpanel)\b/.test(text)){
  return 'Business & Tools';
 }
 if(raw==='database'||raw==='development'||raw==='deployment'||raw==='testing'||raw==='migration'||raw==='developer tools'||raw==='scientific research'||/\b(database|sql|postgres|mongo|redis|neon|supabase|pinecone|clickhouse|cockroach|spanner|alloydb|bigquery|cosmosdb|dataproc|firestore|looker|atlan|databricks|snowflake|prisma|zilliz|tdengine|idmp|lsp|sdk|github|gitlab|gitkraken|vercel|netlify|cloudflare|fastly|aws|azure|docker|terraform|playwright|postman|expo|unity|unreal|laravel|coderabbit|qodo|deepeval|circleci|buildkite|temporal|twilio|superpowers|serena|sourcegraph|context7|convex|appwrite|boltz|planetscale|railway|render|duckdb|qdrant|mlflow|greptile|mergify|sanity|pixeltable)\b/.test(text)){
  return 'Database & Development';
 }
 if(raw==='productivity'||raw==='communication'||/\b(gmail|outlook|teams|sharepoint|google-drive|google-calendar|google-docs|google-sheets|google-slides|slack|discord|telegram|imessage|zoom|notion|asana|atlassian|jira|confluence|bitbucket|airtable|\bbox\b|dropbox|linear|clickup|zapier|circleback|granola|spotify|remember|hookify|commit-commands|project-artifact|session-report|zotero|miro|desktop-commander)\b/.test(text)){
  return 'Productivity';
 }
 return 'Business & Tools';
}

function buildAppBundles(rawItems:any[]):any[]{
 const groups=new Map<string,{items:any[];title:string;category:(typeof CATEGORIES)[number]}>();
 for(const item of rawItems){
  const slug=extractSlug(item);
  const nameKey=String(item.name??'').toLowerCase().replace(/\s*\(preview\)$/i,'').trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  let key=slug||nameKey||item.id;
  let title=item.name||slug;
  let category=consolidateCategory(item);
  for(const [re,gKey,gTitle,gCat] of APP_GROUP_RULES){
   if(re.test(slug)||re.test(nameKey)){
    key=gKey;
    title=gTitle;
    if(gCat)category=gCat;
    break;
   }
  }
  const existing=groups.get(key);
  if(existing){
   existing.items.push(item);
   if(item.local&&!existing.items[0]?.local)title=item.name;
  }else{
   groups.set(key,{items:[item],title,category});
  }
 }

 return [...groups.entries()].map(([groupKey,{items,title,category}])=>{
  const sorted=[...items].sort((a,b)=>Number(b.installed?1:0)-Number(a.installed?1:0)||Number((b.available!==false)?1:0)-Number((a.available!==false)?1:0)||a.name.localeCompare(b.name));
  const primary=sorted[0];
  const installedVariants=sorted.filter(v=>v.installed);
  const installableVariants=sorted.filter(v=>v.available!==false);
  const combinedDesc=sorted.find(v=>v.available!==false&&v.description)?.description??primary.description??'';
  return {
   ...primary,
   id:'app:'+groupKey,
   _groupKey:groupKey,
   _key:'app:'+groupKey,
   _variants:sorted,
   _category:category,
   name:title,
   description:combinedDesc,
   installed:installedVariants.length>0,
   available:installableVariants.length>0,
   local:installedVariants.length>0&&installedVariants.every(v=>v.local),
   components:sorted.flatMap(v=>v.components??v.installation?.components??[])
  };
 });
}

const GOOGLE_PRODUCT_ICONS:Record<string,string[]>={
 gmail:['https://ssl.gstatic.com/ui/v1/icons/mail/rfr/gmail.ico'],
 'google-drive':['https://ssl.gstatic.com/images/branding/product/2x/drive_2020q4_48dp.png'],
 'google-calendar':['https://ssl.gstatic.com/images/branding/product/2x/hh_calendar_64dp.png'],
 'google-docs':['https://ssl.gstatic.com/docs/documents/images/kix-favicon-2023q4.ico','https://ssl.gstatic.com/images/branding/product/2x/docs_2020q4_48dp.png'],
 'google-sheets':['https://ssl.gstatic.com/docs/spreadsheets/favicon3.ico','https://ssl.gstatic.com/images/branding/product/2x/sheets_2020q4_48dp.png'],
 'google-slides':['https://ssl.gstatic.com/docs/presentations/images/favicon5.ico','https://ssl.gstatic.com/images/branding/product/2x/slides_2020q4_48dp.png'],
 'google-cloud':['https://ssl.gstatic.com/images/branding/product/2x/google_cloud_64dp.png']
};

function resolveIconUrls(item:any):string[]{
 const urls:string[]=[];
 const push=(u?:string)=>{if(u&&!urls.includes(u))urls.push(u);};
 const exactGoogle=GOOGLE_PRODUCT_ICONS[item._groupKey];
 if(exactGoogle)for(const u of exactGoogle)push(u);
 const candidates=item._variants??[item];
 for(const v of candidates){
  const slugPart=extractSlug(v);
  const key=`${slugPart} ${v.name??''} ${item.name??''}`.toLowerCase();
  for(const [re,domain] of DOMAIN_MAP){
   if(re.test(key)){
    push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`);
    push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`);
    break;
   }
  }
  const hp=v.homepage||v.manifest?.homepage||v.manifest?.interface?.websiteURL||v.sourceUrl||'';
  if(hp){
   try{
    const parsed=new URL(hp);
    const host=parsed.hostname.replace(/^www\./i,'');
    if(host&&!/^(github\.com|example\.com)$/i.test(host)&&!host.endsWith('.github.io')){
     push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`);
     push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`);
    }else if(/github\.com$/i.test(host)){
     const owner=parsed.pathname.split('/').filter(Boolean)[0];
     if(owner){
      if(/^anthropics$/i.test(owner))push('https://www.google.com/s2/favicons?domain=claude.ai&sz=64');
      else if(/^openai$/i.test(owner))push('https://www.google.com/s2/favicons?domain=openai.com&sz=64');
      else push(`https://github.com/${encodeURIComponent(owner)}.png?size=64`);
     }
    }
   }catch{}
  }
  const mappedOrg=GITHUB_ORG_ICONS[slugPart];
  if(mappedOrg)push(`https://github.com/${encodeURIComponent(mappedOrg)}.png?size=64`);
  if(v.iconUrl)push(v.iconUrl);
 }
 return urls;
}

function AppBrandIcon({item}:{item:any}){
 const urls=resolveIconUrls(item);
 const [index,setIndex]=useState(0);
 useEffect(()=>{setIndex(0);},[item._key]);
 const src=urls[index];
 if(src){
  return <span className="app-brand-icon"><img src={src} alt="" width={20} height={20} loading="lazy" onError={()=>setIndex(i=>i+1)}/></span>;
 }
 return <span className="app-brand-icon generic"><Puzzle size={16}/></span>;
}

function formatToolName(name:string){
 return name.replace(/^connector_[a-f0-9]+_/,'').replace(/_[a-f0-9]{6}$/,'').replace(/_/g,' ');
}

function appPreviewMatch(groupKey:string,slug:string){
 if(!slug||slug==='all')return true;
 if(groupKey===slug)return true;
 if(slug.startsWith('alloydb')&&groupKey==='alloydb')return true;
 if(slug.startsWith('cloud-sql')&&groupKey.startsWith('cloud-sql'))return true;
 if(['google-cloud-storage','looker','data-agent-kit'].includes(slug)&&groupKey==='google-cloud-storage')return true;
 return false;
}

function PluginDetails({item,appConnectors,appTools,appSkills,onClose,onInstallAndConnect,onConnect,onSaveTokenAndConnect,onAuthorizeUrl,onDisconnect,onRemove,onRefreshTools,onOpenCredentials,busy}:any){
 const dialog=useRef<HTMLDivElement>(null);
 const [apiKey,setApiKey]=useState('');
 const [selectedAppSlug,setSelectedAppSlug]=useState<string>('all');
 const [previewGroups,setPreviewGroups]=useState<any[]>([]);
 const [previewSkills,setPreviewSkills]=useState<any[]>([]);
 const [loadingPreview,setLoadingPreview]=useState(false);

 useEffect(()=>{
  setSelectedAppSlug('all');
  const keys=[...new Set<string>((item._variants??[item]).map((v:any)=>extractSlug(v)).filter(Boolean))];
  if(!keys.length){setPreviewGroups([]);setPreviewSkills([]);return;}
  let cancelled=false;
  setLoadingPreview(true);
  api('/plugins/catalog/preview-tools',{method:'POST',body:JSON.stringify({keys})})
   .then(res=>{if(!cancelled){setPreviewGroups(Array.isArray(res?.groups)?res.groups:[]);setPreviewSkills(Array.isArray(res?.previewSkills)?res.previewSkills:[]);}})
   .catch(()=>{if(!cancelled){setPreviewGroups([]);setPreviewSkills([]);}})
   .finally(()=>{if(!cancelled)setLoadingPreview(false);});
  return()=>{cancelled=true;};
 },[item._key]);

 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  dialog.current?.focus();
  const key=(event:KeyboardEvent)=>{
   if(event.key==='Escape')onClose();
   if(event.key==='Tab'){
    const items=[...dialog.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]')];
    const first=items[0],last=items.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
    else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===dialog.current)){event.preventDefault();first?.focus();}
   }
  };
  document.addEventListener('keydown',key);
  return()=>{document.removeEventListener('keydown',key);previous?.focus();};
 },[]);

 const isConnected=appConnectors.some((c:any)=>c.status==='connected');
 const authConn=appConnectors.find((c:any)=>c.status==='authorization_required'&&c.authorizationUrl);
 const credsConn=appConnectors.find((c:any)=>c.status==='credentials_required');
 const bearerConn=appConnectors.find((c:any)=>(c.authMode==='bearer'&&!c.hasApiKey)||(c.status==='error'&&/dynamic client registration|unauthorized|invalid_client|401|403|forbidden|registration|personal access token|api key|token/i.test(c.error??'')));
 const firstDisconnected=appConnectors.find((c:any)=>c.status!=='connected');
 const variants:any[]=item._variants??[item];
 const installedVariants=variants.filter(v=>v.installed);

 const filteredLiveTools=selectedAppSlug==='all'
  ?appTools
  :appTools.filter((t:any)=>{
    const s=selectedAppSlug.replace(/-/g,' ');
    return (t.name+' '+(t.description??'')).toLowerCase().includes(s.split(' ')[0]);
   });

 const matchingPreviewGroups=previewGroups.filter(g=>appPreviewMatch(g.key,selectedAppSlug));
 const previewToolsCount=matchingPreviewGroups.reduce((n,g)=>n+(g.tools?.length??0),0);
 const hasPreviewAuthOnly=matchingPreviewGroups.some(g=>g.authRequired&&!(g.tools?.length));

 const rawSkills=appSkills.length>0?appSkills:previewSkills;
 const filteredSkills=selectedAppSlug==='all'?rawSkills:rawSkills.filter((s:any)=>!s.appKey||s.appKey===selectedAppSlug||s.appKey==='claude');

 const submitToken=(e:React.FormEvent)=>{
  e.preventDefault();
  if(!bearerConn||!apiKey.trim())return;
  void onSaveTokenAndConnect(item,bearerConn,apiKey.trim());
  setApiKey('');
 };

 return <div className="modal-backdrop" onClick={onClose}>
  <div ref={dialog} className="dialog plugin-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="plugin-detail-title" tabIndex={-1} onClick={event=>event.stopPropagation()}>
   <div className="dialog-heading">
    <div style={{display:'flex',alignItems:'center',gap:10}}>
     <AppBrandIcon item={item}/>
     <h2 id="plugin-detail-title">{item.name}</h2>
    </div>
    <button className="icon-button" aria-label="Close app details" onClick={onClose}><X size={18}/></button>
   </div>
   <span className="official-publisher">{item._category} · {item.local?'Imported app':item.sourceFamily??'Horizon Apps'}</span>
   <p>{item.description}</p>
   {item.author?.name&&<p className="form-note">By {item.author.name}</p>}

   {variants.length>1&&<div className="app-connector-box">
    <strong>Included Apps ({installedVariants.length}/{variants.length} installed)</strong>
    <div className="app-modules-row">
     <button type="button" className={`app-module-chip selectable ${selectedAppSlug==='all'?'selected':''}`} onClick={()=>setSelectedAppSlug('all')}>All ({variants.length})</button>
     {variants.map((v:any)=>{
      const vSlug=extractSlug(v);
      return <button type="button" key={v.id+v.name} className={`app-module-chip selectable ${v.installed?'installed':''} ${selectedAppSlug===vSlug?'selected':''}`} onClick={()=>setSelectedAppSlug(prev=>prev===vSlug?'all':vSlug)}>
       {v.installed&&<CheckCircle2 size={11}/>}{v.name}
      </button>;
     })}
    </div>
   </div>}

   {item.installed&&authConn&&<div className="app-connect-banner">
    <div>
     <strong>Connect {item.name}</strong>
     <small>Authorize your {item.name} account in the browser to automatically load its tools and permissions.</small>
    </div>
    <button type="button" className="primary-button" disabled={!!busy} onClick={()=>onAuthorizeUrl(item,authConn.authorizationUrl)}><Plug size={14}/>Connect {item.name}</button>
   </div>}

   {item.installed&&!authConn&&credsConn&&<div className="app-connect-banner">
    <div>
     <strong>OAuth Credentials Required</strong>
     <small>{credsConn.error||'Add your OAuth Client ID and Secret in Settings → Workspace → Credentials, then connect your account.'}</small>
    </div>
    <button type="button" className="primary-button" disabled={!!busy} onClick={()=>{onClose();onOpenCredentials?.();}}><KeyRound size={14}/>Open OAuth Credentials</button>
   </div>}

   {item.installed&&!authConn&&!credsConn&&bearerConn&&<form className="app-connect-banner column" onSubmit={submitToken}>
    <div>
     <strong>Connect {item.name}</strong>
     <small>Enter your {item.name} API key or personal access token to authorize and fetch its live tools.</small>
    </div>
    <div className="app-token-row">
     <input type="password" placeholder={`Paste ${item.name} API key / token`} value={apiKey} onChange={e=>setApiKey(e.target.value)} required autoFocus/>
     <button type="submit" className="primary-button" disabled={!!busy||!apiKey.trim()}><KeyRound size={14}/>Connect {item.name}</button>
    </div>
   </form>}

   {item.installed&&appConnectors.length>0&&!authConn&&!credsConn&&!bearerConn&&<div className="app-connector-box">
    <strong>Connection status</strong>
    {appConnectors.map((c:any)=><div className="app-connector-row" key={c.id}>
     <div>
      <div>{c.name}</div>
      <small>{c.status==='connected'?`Connected · ${c.toolCount??appTools.length} tools exposed to AI`:c.status==='connecting'?'Connecting…':c.error?c.error:'Ready to connect'}</small>
     </div>
     {c.status==='connected'?(
      <button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>onDisconnect(c.id)}>Disconnect</button>
     ):(
      <button type="button" className="primary-button compact" disabled={!!busy} onClick={()=>onConnect(item,[c])}>Connect</button>
     )}
    </div>)}
   </div>}

   {appTools.length>0?(
    <div className="app-connector-box">
     <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
      <strong><Wrench size={12}/> AI Tools ({filteredLiveTools.length}) · Active in chat</strong>
      {appConnectors.length>0&&<button type="button" className="text-action" disabled={!!busy} onClick={()=>onRefreshTools(appConnectors)}>Refresh tools</button>}
     </div>
     <div className="app-tools-list">{filteredLiveTools.map((t:any)=><div className="app-tool-item" key={t.name}><code>{formatToolName(t.name)}</code><small>{t.description}</small></div>)}</div>
    </div>
   ):(loadingPreview||previewToolsCount>0||hasPreviewAuthOnly)&&(
    <div className="app-connector-box">
     <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
      <strong><Wrench size={12}/> {previewToolsCount>0?`AI Tools (${previewToolsCount}) · Exposed when connected`:'AI Tools'}</strong>
     </div>
     {loadingPreview&&!previewToolsCount?(
      <p className="form-note" style={{margin:'4px 0 0'}}>Loading available MCP tools…</p>
     ):previewToolsCount>0?(
      <div className="app-tools-list">
       {matchingPreviewGroups.map(g=>g.tools?.length?(
        <div className="app-tool-group" key={g.url+g.key}>
         {(variants.length>1||matchingPreviewGroups.length>1)&&<div className="app-tool-group-label">{g.appName} ({g.tools.length})</div>}
         {g.tools.map((t:any)=><div className="app-tool-item" key={g.url+t.name}><code>{t.name}</code><small>{t.description}</small></div>)}
        </div>
       ):null)}
      </div>
     ):(
      <p className="form-note" style={{margin:'4px 0 0'}}>Authorize {item.name} in your browser after installing to list and expose its live MCP tools to Horizon AI.</p>
     )}
    </div>
   )}

   {filteredSkills.length>0&&<div className="app-connector-box">
    <strong><BookOpen size={12}/> Skills ({filteredSkills.length}) {appSkills.length>0?'· Active in AI chat':'· Included in app'}</strong>
    <div className="app-tools-list">{filteredSkills.map((s:any)=><div className="app-tool-item" key={s.id}><strong>{s.name}</strong><small>{s.description}</small></div>)}</div>
   </div>}

   <div className="dialog-actions">
    {item.installed?<>
     <button className="secondary-button" disabled={!!busy} onClick={()=>onRemove(item)}><Trash2 size={14}/>Uninstall</button>
     {!authConn&&!credsConn&&!bearerConn&&firstDisconnected&&!isConnected&&<button className="primary-button" disabled={!!busy} onClick={()=>onConnect(item,appConnectors)}><Plug size={14}/>Connect {item.name}</button>}
    </>:<button className="primary-button" disabled={!!busy||!item.available} onClick={()=>onInstallAndConnect(item)}><Download size={14}/>{busy===item.id?'Setting up…':'Install'}</button>}
   </div>
  </div>
 </div>;
}

export function OfficialPluginsView({onError,onRefresh,onOpenSettings}:any){
 const [plugins,setPlugins]=useState<any[]>([]),[connectors,setConnectors]=useState<any[]>([]),[tools,setTools]=useState<any[]>([]),[skills,setSkills]=useState<any[]>([]);
 const [connectorTools,setConnectorTools]=useState<Record<string,any[]>>({});
 const [query,setQuery]=useState(''),[busy,setBusy]=useState(''),[selected,setSelected]=useState<string|null>(null);
 const [view,setView]=useState('discover'),[localPlugins,setLocalPlugins]=useState<any[]>([]),[notice,setNotice]=useState('');
 const [features,setFeatures]=useState('all'),[category,setCategory]=useState('all');
 const [expandedCats,setExpandedCats]=useState<Record<string,boolean>>({});
 const awaitingOAuth=useRef(false);

 const fetchConnectorTools=async(conns:any[])=>{
  const connected=conns.filter(c=>c.status==='connected');
  if(!connected.length){setConnectorTools({});return;}
  const entries=await Promise.all(connected.map(async c=>{
   try{
    const res=await api('/connectors/'+c.id+'/tools?limit=256');
    return [c.id,res?.tools??[]] as const;
   }catch{return [c.id,[]] as const;}
  }));
  setConnectorTools(Object.fromEntries(entries));
 };

 const refresh=()=>Promise.all([api('/plugins/catalog'),api('/plugins'),api('/connectors'),api('/tools'),api('/skills')]).then(async([value,installed,conns,toolList,skillList])=>{
  const connArray=Array.isArray(conns)?conns:[];
  setPlugins(value.plugins??[]);
  setConnectors(connArray);
  setTools(Array.isArray(toolList)?toolList:[]);
  setSkills(Array.isArray(skillList)?skillList:[]);
  setLocalPlugins(installed.filter((item:any)=>!item.officialPluginId).map((item:any)=>({...item,id:'local:'+item.id,local:true,installed:true,installation:item})));
  await fetchConnectorTools(connArray);
  awaitingOAuth.current=connArray.some((c:any)=>c.status==='authorization_required'||c.status==='connecting');
 });

 useEffect(()=>{void refresh().catch(error=>onError(error.message));},[]);

 useEffect(()=>{
  const onFocus=()=>{if(awaitingOAuth.current)void refresh().catch(()=>{});};
  window.addEventListener('focus',onFocus);
  return()=>window.removeEventListener('focus',onFocus);
 },[]);

 useEffect(()=>{
  if(!selected)return;
  const timer=setInterval(()=>{
   if(awaitingOAuth.current)void refresh().catch(()=>{});
  },1500);
  return()=>clearInterval(timer);
 },[selected]);

 const action=async(id:string,work:()=>Promise<any>)=>{
  setBusy(id);
  try{await work();await refresh();await onRefresh();}
  catch(error){onError((error as Error).message);}
  finally{setBusy('');}
 };

 const prepareConnections=async(connsToConnect:any[])=>{
  for(const conn of connsToConnect){
   if(conn.status==='connected'||(conn.authMode==='bearer'&&!conn.hasApiKey))continue;
   await api('/connectors/'+conn.id+'/connect',{method:'POST'}).catch(()=>{});
  }
 };

 const installAndConnect=(item:any)=>action(item.id,async()=>{
  const variants=(item._variants??[item]).filter((v:any)=>v.available!==false&&!v.installed);
  const installedResults:any[]=[];
  const errors:string[]=[];
  for(const v of variants){
   try{
    installedResults.push(await api('/plugins/catalog/'+encodeURIComponent(v.id)+'/install',{method:'POST'}));
   }catch(err){
    errors.push((err as Error).message);
   }
  }
  if(!installedResults.length&&errors.length)throw new Error(errors[0]);
  const allConns=await api('/connectors');
  const ids=installedResults.flatMap((r:any)=>r?.connectorIds??r?.installation?.connectorIds??[]);
  const matching=(Array.isArray(allConns)?allConns:[]).filter((c:any)=>ids.includes(c.id));
  await prepareConnections(matching);
  setSelected(item.id);
  setNotice(`${item.name} installed${matching.length?' — click Connect to authorize and load tools.':'.'}`);
 });

 const connectInstalled=(item:any,appConns:any[])=>action(item.id,async()=>{
  await prepareConnections(appConns);
  setSelected(item.id);
 });

 const authorizeUrl=async(item:any,url:string)=>{
  try{
   awaitingOAuth.current=true;
   await openConnectorAuthorization(url);
   setNotice(`Finish signing in to ${item.name} in the browser — tools load automatically.`);
  }catch(err){onError((err as Error).message);}
 };

 const saveTokenAndConnect=(item:any,conn:any,token:string)=>action(item.id,async()=>{
  const saved=await api('/connectors',{method:'POST',body:JSON.stringify({id:conn.id,name:conn.name,url:conn.url,authMode:'bearer',apiKey:token})});
  if(saved?.id)await api('/connectors/'+saved.id+'/connect',{method:'POST'});
  setNotice(`${item.name} connected and tools fetched.`);
 });

 const disconnectConnector=(connectorId:string)=>action(connectorId,async()=>{
  await api('/connectors/'+connectorId+'/disconnect',{method:'POST'});
  setNotice('App disconnected.');
 });

 const refreshTools=(appConns:any[])=>action('refresh-tools',async()=>{
  for(const c of appConns){
   if(c.status==='connected')await api('/connectors/'+c.id+'/connect',{method:'POST'}).catch(()=>{});
  }
  await fetchConnectorTools(appConns);
  setNotice('Fetched latest tools.');
 });

 const remove=(item:any)=>action(item.id,async()=>{
  const installedVariants=(item._variants??[item]).filter((v:any)=>v.installation?.id);
  for(const v of installedVariants){
   await api('/plugins/'+v.installation.id,{method:'DELETE'});
  }
  if(selected===item.id)setSelected(null);
 });

 const all=buildAppBundles([...plugins,...localPlugins]);

 const getVariantConnectorIds=(item:any)=>(item._variants??[item]).flatMap((v:any)=>v.installation?.connectorIds??[]);
 const getVariantSkillIds=(item:any)=>(item._variants??[item]).flatMap((v:any)=>v.installation?.skillIds??[]);

 const items=all.filter(item=>{
  if(view==='discover'&&(item.local||item.installed||!item.available))return false;
  if(view==='installed'&&!item.installed)return false;
  const searchPool=(item._variants??[item]).map((v:any)=>v.name+' '+(v.description??'')).join(' ').toLowerCase();
  if(!(item.name.toLowerCase().includes(query.toLowerCase())||searchPool.includes(query.toLowerCase())))return false;
  if(category!=='all'&&item._category!==category)return false;
  if(features==='skills'){
   const hasSkill=(item._variants??[item]).some((v:any)=>(v.installation?.skillIds?.length??v.selectedSkills?.length??v.skillIds?.length??0)>0);
   if(!hasSkill)return false;
  }
  if(features==='connectors'){
   const hasConn=getVariantConnectorIds(item).length>0||(item._variants??[item]).some((v:any)=>!!v.manifest?.mcpServers||!!v.manifest?.apps);
   if(!hasConn)return false;
  }
  return true;
 }).sort((a,b)=>a.name.localeCompare(b.name));

 const detail=all.find(item=>item.id===selected);
 const getAppConnectors=(item:any)=>{const ids=new Set(getVariantConnectorIds(item));return connectors.filter((c:any)=>ids.has(c.id));};
 const getAppTools=(item:any)=>{
  const appConns=getAppConnectors(item);
  const direct=appConns.flatMap((c:any)=>connectorTools[c.id]??[]);
  if(direct.length)return direct;
  const prefixes=appConns.map((c:any)=>c.toolPrefix).filter(Boolean);
  return tools.filter((t:any)=>t.capability==='connector'&&prefixes.some((p:string)=>t.name.startsWith(p)));
 };
 const getAppSkills=(item:any)=>{
  const ids=new Set(getVariantSkillIds(item));
  const pluginIds=new Set((item._variants??[item]).map((v:any)=>v.installation?.id).filter(Boolean));
  return skills.filter((s:any)=>ids.has(s.id)||pluginIds.has(s.pluginId));
 };

 const renderCard=(item:any)=>{
  const appConns=getAppConnectors(item);
  const connected=item.installed&&(appConns.length?appConns.some((c:any)=>c.status==='connected'):!(item.components??[]).some((c:any)=>/adapter|connection-required|host-integration/i.test(c.status??'')));
  return <article className="compact-plugin-card app-inline-card clickable-app-card" key={item._key} onClick={()=>setSelected(item.id)}>
   <AppBrandIcon item={item}/>
   <strong className="app-inline-title" title={item.name}>{item.name}</strong>
   <div className="app-inline-action" onClick={e=>e.stopPropagation()}>
    {item.installed?(
     connected?<span className="app-connected-pill"><CheckCircle2 size={12}/>Connected</span>
     :<button className="secondary-button compact" disabled={!!busy} onClick={()=>void connectInstalled(item,appConns)}><Plug size={12}/>{busy===item.id?'Connecting…':'Connect'}</button>
    ):(
     <button className="secondary-button compact" disabled={!!busy} onClick={()=>void installAndConnect(item)}>{busy===item.id?'Setting up…':'Install'}</button>
    )}
   </div>
  </article>;
 };

 return <section className="library-page official-plugin-marketplace">
  <div className="page-heading">
   <div><h1>Apps</h1><p>Connect your favorite apps to bring both their live tools and skills into Horizon.</p></div>
   <div className="button-group"><AddPackageMenu kind="plugins" onImported={async()=>{setView('installed');await refresh();await onRefresh();}} onError={onError}/><button className="secondary-button" disabled={!!busy} onClick={()=>action('refresh',()=>api('/plugins/catalog/refresh',{method:'POST'}))}><RefreshCw size={14}/>Refresh</button></div>
  </div>
  {notice&&<p role="status" className="form-note">{notice}</p>}
  <div className="page-tabs">
   <button className={view==='discover'?'selected':''} aria-pressed={view==='discover'} onClick={()=>setView('discover')}>Discover</button>
   <button className={view==='installed'?'selected':''} aria-pressed={view==='installed'} onClick={()=>setView('installed')}>Yours</button>
  </div>
  <div className="library-filters">
   <label className="search-input"><Search size={16}/><input aria-label="Search apps" placeholder="Search apps" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <ChoiceSelect aria-label="App contents" value={features} onChange={(event:any)=>setFeatures(event.target.value)}><option value="all">All apps</option><option value="skills">With skills</option><option value="connectors">With connections</option></ChoiceSelect>
   <ChoiceSelect aria-label="App category" value={category} onChange={(event:any)=>setCategory(event.target.value)}><option value="all">All categories</option>{CATEGORIES.map(value=><option key={value} value={value}>{value}</option>)}</ChoiceSelect>
  </div>

  {view==='discover'?CATEGORIES.map(cat=>{
   const catItems=items.filter(item=>item._category===cat);
   if(!catItems.length)return null;
   const forceExpand=!!query.trim()||category!=='all'||!!expandedCats[cat];
   const visible=forceExpand?catItems:catItems.slice(0,10);
   return <div className="apps-category-group" key={cat}>
    <div className="apps-category-header">
     <h3 className="apps-category-heading">{cat}</h3>
     {!query.trim()&&category==='all'&&catItems.length>10&&<button type="button" className="text-action" onClick={()=>setExpandedCats(prev=>({...prev,[cat]:!prev[cat]}))}>{forceExpand?'Show less':`View all ${cat}`}</button>}
    </div>
    <div className="apps-five-grid">{visible.map(renderCard)}</div>
   </div>;
  }):<div className="apps-five-grid">{items.map(renderCard)}</div>}

  {!items.length&&<p className="form-note">{view==='installed'?'No apps installed yet.':'No matching apps.'}</p>}
  {detail&&<PluginDetails item={detail} appConnectors={getAppConnectors(detail)} appTools={getAppTools(detail)} appSkills={getAppSkills(detail)} onClose={()=>setSelected(null)} onInstallAndConnect={installAndConnect} onConnect={connectInstalled} onSaveTokenAndConnect={saveTokenAndConnect} onAuthorizeUrl={authorizeUrl} onDisconnect={disconnectConnector} onRemove={remove} onRefreshTools={refreshTools} onOpenCredentials={()=>onOpenSettings?.('credentials')} busy={busy}/>}
 </section>;
}
