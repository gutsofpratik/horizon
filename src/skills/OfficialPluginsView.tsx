import {SettingsDialog} from '../settings/SettingsDialog';
import {useEffect,useRef,useState} from 'react';
import {
 Puzzle,Search,X,Plug,CheckCircle2,BookOpen,KeyRound,
 MoreHorizontal,Plus,Upload,Sparkles,Store,ArrowLeft,ArrowRight,Globe,
 Check,Palette,Code2,Briefcase,Shield,Bot,Layers,MessageSquare,Landmark,Workflow,
 ChevronDown,ChevronUp,ChevronLeft,ChevronRight,Share2,Copy,ExternalLink
} from 'lucide-react';
import {api} from '../app/api';
import {openConnectorAuthorization} from '../app/ConnectorsView';
import {
 FEATURED_DIRECTORY_BANNERS,ACTIVE_FEATURED_DEFS,MOST_USED_DEFS,POPULAR_CATEGORY_DEFS,
 DIRECTORY_TOPICS,DIRECTORY_DEPARTMENTS,DIRECTORY_INDUSTRIES,DIRECTORY_TYPES,
 isVerifiedPlugin,resolveFeaturedBundle,matchesTopicFilter,matchesDepartmentFilter,matchesIndustryFilter,
 toHorizonText,conciseDesc
} from './pluginsDirectoryData';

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
 [/^frontend-design$/,'frontend-design','Frontend Design','Creativity & Design'],
 [/^(?:agent-sdk-dev|claude-code-setup|claude-md-management|claude-security|code-modernization|code-review|code-simplifier|commit-commands|cwc-makers|explanatory-output-style|fakechat|feature-dev|hookify|learning-output-style|math-olympiad|math-proof|mcp-apps|mcp-server-dev|mcp-tunnels|playground|plugin-dev|pr-review-toolkit|project-artifact|ralph-loop|receipts|remember|security-guidance|session-report|skill-creator)$/,'claude','Claude','AI Tools'],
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

function PluginDetailsPage({
 item,backLabel,appConnectors,appTools,appSkills,relatedItems,onSelectRelated,onBack,
 onInstallAndConnect,onConnect,onSaveTokenAndConnect,onAuthorizeUrl,onDisconnect,onRemove,
 onToggleSkill,onOpenCredentials,onTry,onShare,busy
}:any){
 const [apiKey,setApiKey]=useState('');
 const [selectedAppSlug,setSelectedAppSlug]=useState<string>('all');
 const [previewGroups,setPreviewGroups]=useState<any[]>([]);
 const [previewSkills,setPreviewSkills]=useState<any[]>([]);
 const [loadingPreview,setLoadingPreview]=useState(false);
 const [connectorExpanded,setConnectorExpanded]=useState(true);
 const [showAllTools,setShowAllTools]=useState(false);

 useEffect(()=>{
  setSelectedAppSlug('all');
  setShowAllTools(false);
  setConnectorExpanded(true);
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

 const title=item.displayLabel??item.name;
 const isSkill=item._kind==='skill';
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
 const previewTools=matchingPreviewGroups.flatMap(g=>g.tools??[]);
 const allListedTools=filteredLiveTools.length>0?filteredLiveTools.map((t:any)=>formatToolName(t.name)):previewTools.map((t:any)=>t.name);
 const visibleToolNames=showAllTools?allListedTools:allListedTools.slice(0,8);

 const rawSkills=appSkills.length>0?appSkills:previewSkills;
 const filteredSkills=selectedAppSlug==='all'?rawSkills:rawSkills.filter((s:any)=>!s.appKey||s.appKey===selectedAppSlug||s.appKey==='claude');

 const primaryUrl=appConnectors[0]?.url||matchingPreviewGroups[0]?.url||item.homepage||item.manifest?.homepage||item.sourceUrl||'';
 let hostName='';
 try{if(primaryUrl)hostName=new URL(primaryUrl).hostname;}catch{}
 const rawAuthor=item.author?.name??item.sourceFamily??'Horizon';
 const authorName=/^anthropic$/i.test(String(rawAuthor).trim())?'Horizon':toHorizonText(String(rawAuthor),true);
 const verified=isVerifiedPlugin(item);
 const docUrl=item.homepage||item.manifest?.homepage||item.sourceUrl||'';
 const shortDesc=conciseDesc(item.description||`Connect ${title} with Horizon`,135,true);
 const fullDesc=toHorizonText(item.description||`Connect ${title} to search, read, and take action directly from Horizon.`,true);

 const samplePrompts=[
  `Use ${title} to summarize recent updates`,
  `Search ${title} for key items and action steps`,
  `Draft an update with ${title}`
 ];

 const submitToken=(e:React.FormEvent)=>{
  e.preventDefault();
  if(!bearerConn||!apiKey.trim())return;
  void onSaveTokenAndConnect(item,bearerConn,apiKey.trim());
  setApiKey('');
 };

 const realScreenshots=[
  ...(Array.isArray(item.screenshots)?item.screenshots:[]),
  ...(Array.isArray(item.manifest?.screenshots)?item.manifest.screenshots:[]),
  ...variants.flatMap((v:any)=>[...(Array.isArray(v.screenshots)?v.screenshots:[]),...(Array.isArray(v.manifest?.screenshots)?v.manifest.screenshots:[])])
 ].filter((s:any)=>typeof s==='string'&&s.trim().length>0);

 return <div className="plugin-detail-page">
  <button type="button" className="plugin-back-link" onClick={onBack}>
   <ArrowLeft size={14}/><span>{backLabel}</span>
  </button>

  <div className="plugin-detail-top">
   <div className="plugin-detail-identity">
    <div className="plugin-detail-icon-lg">
     {isSkill?<span className="app-brand-icon generic"><BookOpen size={20}/></span>:<AppBrandIcon item={item}/>}
    </div>
    <div>
     <h1>{title}</h1>
     <p className="plugin-detail-tagline">By {authorName} · {shortDesc}</p>
    </div>
   </div>
   <div className="plugin-detail-top-actions">
    <button type="button" className="icon-button" aria-label={`Share ${title}`} onClick={()=>onShare?.(item)}><Share2 size={16}/></button>
    {isSkill?(
     <button type="button" className="plugins-add-solid" disabled={!!busy} onClick={()=>void onToggleSkill(item)}>{item.installed?'Remove':'Add'}</button>
    ):item.installed?(
     <button type="button" className="secondary-button" disabled={!!busy} onClick={()=>void onRemove(item)}>{busy===item.id?'Removing…':'Remove'}</button>
    ):(
     <button type="button" className="plugins-add-solid" disabled={!!busy||!item.available} onClick={()=>void onInstallAndConnect(item)}>{busy===item.id?'Connecting…':'Add'}</button>
    )}
   </div>
  </div>

  <div className="plugin-detail-grid">
   <div className="plugin-detail-main">
    <p className="plugin-detail-description">{conciseDesc(fullDesc,180,true)}</p>

    {realScreenshots.length>0&&(
     <div className="plugin-detail-previews">
      {realScreenshots.slice(0,2).map((shot:string,idx:number)=>(
       <div className="plugin-preview-card" key={idx}>
        <div className="plugin-preview-shot-wrap">
         <img className="plugin-preview-shot-img" src={shot} alt={`${title} screenshot ${idx+1}`} loading="lazy"/>
        </div>
       </div>
      ))}
     </div>
    )}

    {variants.length>1&&(
     <div className="plugin-detail-subapps">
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
     </div>
    )}

    {item.installed&&authConn&&(
     <div className="app-connect-banner">
      <div><strong>Authorize {title}</strong><small>Sign in via browser to enable its live tools.</small></div>
      <button type="button" className="primary-button" disabled={!!busy} onClick={()=>onAuthorizeUrl(item,authConn.authorizationUrl)}><Plug size={14}/>Connect {title}</button>
     </div>
    )}

    {item.installed&&!authConn&&credsConn&&(
     <div className="app-connect-banner">
      <div><strong>OAuth Credentials Required</strong><small>{credsConn.error||'Add your OAuth Client ID and Secret in Settings → Credentials.'}</small></div>
      <button type="button" className="primary-button" disabled={!!busy} onClick={()=>onOpenCredentials?.()}><KeyRound size={14}/>Open Credentials</button>
     </div>
    )}

    {item.installed&&!authConn&&!credsConn&&bearerConn&&(
     <form className="app-connect-banner column" onSubmit={submitToken}>
      <div><strong>API Key Required</strong><small>Paste your {title} API key or token to connect.</small></div>
      <div className="app-token-row">
       <input type="password" placeholder={`Paste ${title} API key`} value={apiKey} onChange={e=>setApiKey(e.target.value)} required/>
       <button type="submit" className="primary-button" disabled={!!busy||!apiKey.trim()}><KeyRound size={14}/>Connect</button>
      </div>
     </form>
    )}

    <div className="plugin-detail-connectors">
     <h3>{isSkill?'Skill Specification':'Connectors'}</h3>
     <div className="plugin-spec-card">
      <div className="plugin-spec-header">
       <div style={{display:'flex',alignItems:'center',gap:8}}>
        {isSkill?<span className="app-brand-icon generic"><BookOpen size={16}/></span>:<AppBrandIcon item={item}/>}
        <strong>{title}</strong>
       </div>
       <div style={{display:'flex',alignItems:'center',gap:8}}>
        <span className="plugin-spec-status">{isSkill?(item.installed?'Connected':'Available'):isConnected?'Connected':authConn?'Sign-in required':'Not connected'}</span>
        {!isSkill&&(
         item.installed?(
          isConnected?<button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>onDisconnect(appConnectors[0].id)}>Disconnect</button>
          :authConn?<button type="button" className="primary-button compact" disabled={!!busy} onClick={()=>onAuthorizeUrl(item,authConn.authorizationUrl)}>Connect</button>
          :credsConn?<button type="button" className="primary-button compact" disabled={!!busy} onClick={()=>onOpenCredentials?.()}>Connect</button>
          :firstDisconnected?<button type="button" className="primary-button compact" disabled={!!busy} onClick={()=>onConnect(item,appConnectors)}>Connect</button>:null
         ):item.available?(
          <button type="button" className="primary-button compact" disabled={!!busy} onClick={()=>void onInstallAndConnect(item)}>{busy===item.id?'Connecting…':'Connect'}</button>
         ):null
        )}
        <button type="button" className="icon-button" aria-label="Toggle connector details" onClick={()=>setConnectorExpanded(e=>!e)}>
         {connectorExpanded?<ChevronUp size={15}/>:<ChevronDown size={15}/>}
        </button>
       </div>
      </div>

      {connectorExpanded&&(
       <div className="plugin-spec-rows">
        {primaryUrl&&(
         <div className="plugin-spec-row">
          <span>Connector URL</span>
          <div className="plugin-spec-url">
           <code>{primaryUrl}</code>
           <button type="button" className="icon-button" aria-label="Copy URL" onClick={()=>{void navigator.clipboard?.writeText(primaryUrl);}}><Copy size={12}/></button>
          </div>
         </div>
        )}
        <div className="plugin-spec-row">
         <span>Tools</span>
         <div>
          {loadingPreview&&!allListedTools.length?(
           <span className="plugin-spec-muted">Loading available tools…</span>
          ):allListedTools.length?(
           <>
            <div className="plugin-spec-tools">{visibleToolNames.join(', ')}{!showAllTools&&allListedTools.length>8?', …':''}</div>
            {allListedTools.length>8&&(
             <button type="button" className="text-action" onClick={()=>setShowAllTools(s=>!s)}>{showAllTools?'Show less':`Show all ${allListedTools.length}`}</button>
            )}
           </>
          ):(
           <span className="plugin-spec-muted">{isSkill?'Skill instructions & prompt workflows':'Connect to inspect live MCP tools'}</span>
          )}
         </div>
        </div>
        <div className="plugin-spec-row">
         <span>Capabilities</span>
         <div>{filteredSkills.length>0?'Tools, Skills & In-chat UI':'In-chat UI'}</div>
        </div>
        <div className="plugin-spec-row">
         <span>Sign-In</span>
         <div>{bearerConn?'API key':isSkill?'Not required':'Required'}</div>
        </div>
       </div>
      )}
     </div>
    </div>

    {filteredSkills.length>0&&(
     <div className="plugin-detail-connectors" style={{marginTop:16}}>
      <h3>Included skills ({filteredSkills.length})</h3>
      <div className="plugin-spec-card">
       <div className="app-tools-list">{filteredSkills.map((s:any)=><div className="app-tool-item" key={s.id??s.name}><strong>{s.name}</strong><small>{s.description}</small></div>)}</div>
      </div>
     </div>
    )}

    <div className="plugin-detail-try">
     <h3>Try it</h3>
     <div className="plugin-try-chips">
      {samplePrompts.map((p,i)=><button key={i} type="button" className="plugin-try-chip" onClick={()=>onTry?.(p)}>&ldquo;{p}&rdquo;</button>)}
     </div>
    </div>
   </div>

   <aside className="plugin-detail-meta">
    <div className="plugin-meta-block">
     <label>Developer</label>
     <div className="plugin-meta-value">
      <span>{authorName}</span>
      {verified&&<span className="plugin-verified-tag"><CheckCircle2 size={12}/>Verified</span>}
     </div>
    </div>
    <div className="plugin-meta-block">
     <label>Safety and access</label>
     <div className="plugin-meta-value column">
      <span>{hostName?`Can send data to ${hostName}`:'Runs inside your Horizon workspace'}</span>
      <span className="plugin-spec-muted">Scanned by Horizon</span>
     </div>
    </div>
    <div className="plugin-meta-block">
     <label>Authorization</label>
     <div className="plugin-meta-value">{bearerConn?'API key required':isSkill?'None':'Sign-in required'}</div>
    </div>
    <div className="plugin-meta-block">
     <label>Categories</label>
     <div className="plugin-meta-cats">
      <span className="directory-chip">{item._category||'Productivity'}</span>
     </div>
    </div>
    <div className="plugin-meta-block">
     <label>Listed</label>
     <div className="plugin-meta-value">{item.local?'Workspace custom':'Horizon Directory'}</div>
    </div>
    {docUrl&&(
     <div className="plugin-meta-block">
      <label>More info</label>
      <div className="plugin-meta-links">
       <a href={docUrl} target="_blank" rel="noreferrer">Developer website <ExternalLink size={12}/></a>
      </div>
     </div>
    )}
   </aside>
  </div>

  {relatedItems.length>0&&(
   <div className="plugin-detail-related">
    <h3>Related plugins</h3>
    <div className="directory-two-col">
     {relatedItems.map((rel:any)=>(
      <button type="button" className="directory-list-row" key={rel._key} onClick={()=>onSelectRelated(rel)}>
       <AppBrandIcon item={rel}/>
       <div className="directory-list-info">
        <div className="plugin-list-title-row">
         <strong>{rel.displayLabel??rel.name}</strong>
         {isVerifiedPlugin(rel)&&<CheckCircle2 size={13} className="plugin-verified-icon"/>}
        </div>
        <p className="directory-list-desc">{conciseDesc(rel.description,105,true)}</p>
        <small className="plugin-list-meta">{rel._category} · By {/^anthropic$/i.test(String(rel.author?.name??''))?'Horizon':toHorizonText(String(rel.author?.name??rel.sourceFamily??'Horizon'),true)}</small>
       </div>
      </button>
     ))}
    </div>
   </div>
  )}
 </div>;
}

function ThreeLineFilterIcon(){
 return <svg width="15" height="15" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
  <line x1="1.5" y1="3.5" x2="12.5" y2="3.5"/>
  <line x1="3.5" y1="7" x2="10.5" y2="7"/>
  <line x1="5.2" y1="10.5" x2="8.8" y2="10.5"/>
 </svg>;
}

function CategoryGlyph({id}:{id:string}){
 switch(id){
  case 'Google':return <Globe size={16}/>;
  case 'AI Tools':return <Bot size={16}/>;
  case 'Creativity & Design':return <Palette size={16}/>;
  case 'Database & Development':return <Code2 size={16}/>;
  case 'Security & Monitoring':return <Shield size={16}/>;
  case 'Business & Tools':return <Briefcase size={16}/>;
  case 'Communication':return <MessageSquare size={16}/>;
  case 'Finance':return <Landmark size={16}/>;
  case 'Automation':return <Workflow size={16}/>;
  default:return <Layers size={16}/>;
 }
}

export function OfficialPluginsView({onError,onRefresh,onOpenSettings,onTry,currentView,onNavigate}:any){
 const [plugins,setPlugins]=useState<any[]>([]),[connectors,setConnectors]=useState<any[]>([]),[tools,setTools]=useState<any[]>([]),[skills,setSkills]=useState<any[]>([]),[extCatalog,setExtCatalog]=useState<any[]>([]);
 const [connectorTools,setConnectorTools]=useState<Record<string,any[]>>({});
 const [query,setQuery]=useState(''),[busy,setBusy]=useState(''),[selectedItem,setSelectedItem]=useState<any>(null);
 const [localPlugins,setLocalPlugins]=useState<any[]>([]),[notice,setNotice]=useState('');
 const [scope,setScope]=useState<'all'|'connector'|'skills'>('all');
 const [trustFilter,setTrustFilter]=useState<'all'|'verified'|'community'>('all');
 const [workflowTab,setWorkflowTab]=useState<'trending'|'new'>('trending');
 const [selectedCategory,setSelectedCategory]=useState<string>('all');
 const [sectionView,setSectionView]=useState<{kind:'active'|'mostUsed'|'workflow'|'categories'|'category';title:string;categoryId?:string}|null>(null);
 const [sectionQuery,setSectionQuery]=useState('');

 const [subPage,setSubPage]=useState<'main'|'upload'|'directory'>(currentView==='directory'?'directory':'main');
 useEffect(()=>{
  if(currentView==='directory'){setSubPage('directory');setSelectedItem(null);}
  else if(currentView==='plugins'||currentView==='skills'){
   setSubPage(prev=>prev==='directory'?'main':prev);
  }
 },[currentView]);
 const [headerMenuOpen,setHeaderMenuOpen]=useState(false);
 const [filterMenuOpen,setFilterMenuOpen]=useState(false);
 const [addMenuOpen,setAddMenuOpen]=useState(false);

 const [dirQuery,setDirQuery]=useState('');
 const [dirFilterOpen,setDirFilterOpen]=useState(false);
 const [dirAddOpen,setDirAddOpen]=useState(false);
 const [dirSlide,setDirSlide]=useState(0);
 const [dirShowAll,setDirShowAll]=useState<'none'|'popular'|'trending'|'connectors'>('none');
 const [dirTopic,setDirTopic]=useState<string>('All');
 const [dirDept,setDirDept]=useState<string>('All');
 const [dirIndustry,setDirIndustry]=useState<string>('All');
 const [dirType,setDirType]=useState<string>('all');

 const [uploadFile,setUploadFile]=useState<File|null>(null);
 const uploadInput=useRef<HTMLInputElement>(null);

 const [modalMode,setModalMode]=useState<''|'connector'|'create-plugin'|'marketplace'|'submit-directory'|'auth-connect'>('');
 const [authModalItem,setAuthModalItem]=useState<any>(null);
 const [authConnTarget,setAuthConnTarget]=useState<any>(null);
 const [authCreds,setAuthCreds]=useState<{providerId:string;providerName:string;clientId:string;clientSecret:string;apiKey:string;mcpUrl:string;mode:'oauth'|'bearer';error?:string}>({providerId:'',providerName:'',clientId:'',clientSecret:'',apiKey:'',mcpUrl:'',mode:'oauth'});
 const [connForm,setConnForm]=useState({name:'',url:'',authMode:'oauth',apiKey:'',clientId:'',clientSecret:''});
 const [pluginForm,setPluginForm]=useState({name:'',description:'',instructions:''});
 const [marketUrl,setMarketUrl]=useState('');
 const [marketPreview,setMarketPreview]=useState<any>(null);
 const [marketSelected,setMarketSelected]=useState<string[]>([]);
 const [submitForm,setSubmitForm]=useState({name:'',url:'',category:'Productivity',description:''});

 const awaitingOAuth=useRef(false);

 useEffect(()=>{
  const close=(e:PointerEvent)=>{
   const t=e.target as HTMLElement|null;
   if(!t?.closest('.plugins-header-menu-wrap'))setHeaderMenuOpen(false);
   if(!t?.closest('.plugins-filter-wrap'))setFilterMenuOpen(false);
   if(!t?.closest('.plugins-add-wrap'))setAddMenuOpen(false);
   if(!t?.closest('.dir-add-wrap'))setDirAddOpen(false);
  };
  document.addEventListener('pointerdown',close);
  return()=>document.removeEventListener('pointerdown',close);
 },[]);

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

 const refresh=()=>Promise.all([
  api('/plugins/catalog'),
  api('/plugins'),
  api('/connectors'),
  api('/tools'),
  api('/skills'),
  api('/extensions/catalog').catch(()=>({skills:[]}))
 ]).then(async([value,installed,conns,toolList,skillList,ext])=>{
  const connArray=Array.isArray(conns)?conns:[];
  setPlugins(value.plugins??[]);
  setConnectors(connArray);
  setTools(Array.isArray(toolList)?toolList:[]);
  setSkills(Array.isArray(skillList)?skillList:[]);
  setExtCatalog(Array.isArray(ext?.skills)?ext.skills:[]);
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
  if(!selectedItem)return;
  const timer=setInterval(()=>{
   if(awaitingOAuth.current)void refresh().catch(()=>{});
  },1500);
  return()=>clearInterval(timer);
 },[selectedItem?._key]);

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

 const openDetail=(item:any)=>{
  setSelectedItem(item);
  const slug=item._groupKey||extractSlug(item)||'item';
  history.replaceState(null,'','/plugins/'+encodeURIComponent(slug));
 };

 const closeDetail=()=>{
  setSelectedItem(null);
  history.replaceState(null,'',subPage==='directory'?'/directory':'/plugins');
 };

 const detectProviderId=(item:any,url='')=>{
  const key=`${item?._groupKey??''} ${item?.name??''} ${url}`.toLowerCase();
  if(/gmail|google[-_ ]?(drive|calendar|docs|sheets|slides|cloud|workspace)|googleapis\.com/.test(key))return {id:'google',name:'Google'};
  if(/slack/.test(key))return {id:'slack',name:'Slack'};
  if(/figma/.test(key))return {id:'figma',name:'Figma'};
  if(/github/.test(key))return {id:'github',name:'GitHub'};
  if(/notion/.test(key))return {id:'notion',name:'Notion'};
  if(/linear/.test(key))return {id:'linear',name:'Linear'};
  if(/atlassian|jira|confluence/.test(key))return {id:'atlassian',name:'Atlassian'};
  if(/hubspot/.test(key))return {id:'hubspot',name:'HubSpot'};
  if(/shopify/.test(key))return {id:'shopify',name:'Shopify'};
  if(/adobe/.test(key))return {id:'adobe',name:'Adobe'};
  return {id:'',name:item?.displayLabel??item?.name??'Service'};
 };

 const openSignInSetup=async(item:any,conn?:any,errMsg?:string)=>{
  const prov=detectProviderId(item,conn?.url||'');
  let savedClientId='';
  if(prov.id){
   try{
    const list=await api('/oauth-credentials');
    const found=(Array.isArray(list)?list:[]).find((p:any)=>p.id===prov.id);
    if(found?.clientId)savedClientId=found.clientId;
   }catch{}
  }
  setAuthModalItem(item);
  setAuthConnTarget(conn??null);
  setAuthCreds({
   providerId:prov.id,
   providerName:prov.name,
   clientId:savedClientId,
   clientSecret:'',
   apiKey:'',
   mcpUrl:conn?.url??'',
   mode:conn?.authMode==='bearer'?'bearer':'oauth',
   error:errMsg||conn?.error
  });
  setModalMode('auth-connect');
 };

 const triggerConnectFlow=async(item:any,conns:any[])=>{
  await prepareConnections(conns);
  const latest=await api('/connectors').catch(()=>[]);
  const ids=new Set(conns.map((c:any)=>c.id));
  const updated=(Array.isArray(latest)?latest:[]).filter((c:any)=>ids.has(c.id));
  const auth=updated.find((c:any)=>c.status==='authorization_required'&&c.authorizationUrl);
  if(auth?.authorizationUrl){
   awaitingOAuth.current=true;
   await openConnectorAuthorization(auth.authorizationUrl);
   setNotice(`Finish signing in to ${item.displayLabel??item.name} in the browser to connect.`);
   return;
  }
  const creds=updated.find((c:any)=>c.status==='credentials_required');
  if(creds){
   await openSignInSetup(item,creds,creds.error);
   return;
  }
  const bearer=updated.find((c:any)=>c.authMode==='bearer'&&!c.hasApiKey);
  if(bearer){
   await openSignInSetup(item,bearer,'Enter your API key or personal access token to connect.');
   return;
  }
  const errored=updated.find((c:any)=>c.status==='error');
  if(errored){
   await openSignInSetup(item,errored,errored.error);
   return;
  }
  if(updated.some((c:any)=>c.status==='connected')){
   setNotice(`${item.displayLabel??item.name} connected.`);
   return;
  }
  await openSignInSetup(item,updated[0]);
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
  const existingIds=(item._variants??[item]).flatMap((v:any)=>v.installation?.connectorIds??[]);
  const newIds=installedResults.flatMap((r:any)=>r?.connectorIds??r?.installation?.connectorIds??[]);
  const ids=[...new Set([...existingIds,...newIds])];
  const matching=(Array.isArray(allConns)?allConns:[]).filter((c:any)=>ids.includes(c.id));
  if(matching.length){
   await triggerConnectFlow(item,matching);
  }else{
   await openSignInSetup(item,undefined,'Connect an MCP server or API key to authorize this integration.');
  }
 });

 const connectInstalled=(item:any,appConns:any[])=>action(item.id,async()=>{
  const auth=appConns.find((c:any)=>c.status==='authorization_required'&&c.authorizationUrl);
  if(auth?.authorizationUrl){
   awaitingOAuth.current=true;
   await openConnectorAuthorization(auth.authorizationUrl);
   setNotice(`Finish signing in to ${item.displayLabel??item.name} in the browser to connect.`);
   return;
  }
  const creds=appConns.find((c:any)=>c.status==='credentials_required');
  if(creds){
   await openSignInSetup(item,creds,creds.error);
   return;
  }
  if(appConns.length){
   await triggerConnectFlow(item,appConns);
  }else{
   await openSignInSetup(item);
  }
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
  if(selectedItem?._key===item._key)closeDetail();
 });

 const toggleSkillInstall=(skill:any)=>action('skill:'+skill.id,async()=>{
  await api('/skills/'+encodeURIComponent(skill.id)+'/install',{method:skill.installed?'DELETE':'POST'});
  setNotice(`${skill.name} ${skill.installed?'removed':'installed'}.`);
 });

 const all=buildAppBundles([...plugins,...localPlugins]);
 const getVariantConnectorIds=(item:any)=>(item._variants??[item]).flatMap((v:any)=>v.installation?.connectorIds??[]);
 const getVariantSkillIds=(item:any)=>(item._variants??[item]).flatMap((v:any)=>v.installation?.skillIds??[]);

 const hasConnector=(item:any)=>getVariantConnectorIds(item).length>0||(item._variants??[item]).some((v:any)=>!!v.manifest?.mcpServers||!!v.manifest?.apps);
 const hasSkill=(item:any)=>(item._variants??[item]).some((v:any)=>(v.installation?.skillIds?.length??v.selectedSkills?.length??v.skillIds?.length??0)>0);

 const isAppBundledSkill=(skill:any)=>Boolean(skill.pluginId||['Claude plugins official','Claude skills collection','openai-plugins','anthropic-skills','superpowers','remotion-skills'].includes(skill.sourceFamily)||String(skill.sourceUrl??'').includes('github.com/anthropics/skills'));
 const standaloneSkills=[...skills,...extCatalog.filter(ext=>!skills.some(s=>s.id===ext.id))]
  .filter(s=>!isAppBundledSkill(s))
  .map(s=>({...s,_kind:'skill',_key:'skill:'+s.id,_category:s.category||'Skills'}));

 useEffect(()=>{
  if(selectedItem||!plugins.length&&!skills.length)return;
  const match=location.pathname.match(/^\/plugins\/(.+)$/);
  if(!match)return;
  const slug=decodeURIComponent(match[1]).toLowerCase();
  const target=all.find(i=>String(i._groupKey||'').toLowerCase()===slug||extractSlug(i)===slug)
   ??standaloneSkills.find(s=>extractSlug(s)===slug||String(s.id).toLowerCase()===slug);
  if(target)setSelectedItem(target);
 },[plugins.length,skills.length]);

 const applyTopFilters=(list:any[])=>list.filter(item=>{
  const text=`${item.displayLabel??item.name??''} ${item.description??''} ${(item._variants??[]).map((v:any)=>v.name+' '+(v.description??'')).join(' ')}`.toLowerCase();
  if(query.trim()&&!text.includes(query.trim().toLowerCase()))return false;
  if(trustFilter==='verified'&&!isVerifiedPlugin(item))return false;
  if(trustFilter==='community'&&isVerifiedPlugin(item))return false;
  if(scope==='connector'&&!hasConnector(item))return false;
  if(scope==='skills'&&item._kind!=='skill'&&!hasSkill(item))return false;
  return true;
 });

 const installedBundled=all.filter(item=>item.installed);
 const installedSkillItems=standaloneSkills.filter(s=>s.installed);
 const bundledConnectorIds=new Set(all.flatMap(getVariantConnectorIds));
 const standaloneConnectors=connectors
  .filter((c:any)=>!bundledConnectorIds.has(c.id))
  .map((c:any)=>({
   id:'conn:'+c.id,
   _key:'conn:'+c.id,
   _category:'Productivity',
   _variants:[],
   name:c.name,
   description:c.url||'Custom MCP connector',
   installed:true,
   available:true,
   installation:{connectorIds:[c.id]}
  }));
 const activeItems=applyTopFilters([...installedBundled,...standaloneConnectors,...installedSkillItems]);
 const mostUsedItems=applyTopFilters(MOST_USED_DEFS.map(d=>resolveFeaturedBundle(d,all)));

 const workflowPool=applyTopFilters(
  scope==='skills'
   ?[...all.filter(hasSkill),...standaloneSkills]
   :[...all,...(scope==='all'?standaloneSkills:[])]
 );

 const workflowItems=(workflowTab==='new'?[...workflowPool].reverse():workflowPool);

 const detailItem=selectedItem?(all.find(item=>item._key===selectedItem._key)||standaloneSkills.find(item=>item._key===selectedItem._key)||selectedItem):null;
 const relatedItems=detailItem?all.filter(item=>item._key!==detailItem._key&&item._category===detailItem._category).slice(0,4):[];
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

 const getItemMeta=(item:any)=>{
  if(item._subMeta)return toHorizonText(item._subMeta,true);
  if(item._kind==='skill')return `Skill · ${toHorizonText(String(item.sourceFamily??'Horizon'),true)}`;
  const isConn=hasConnector(item);
  const isSk=hasSkill(item);
  const kindLabel=isConn&&isSk?'Commands, connector & skills':isConn?'Connector':isSk?'Skill':'Plugin';
  const rawAuthor=item.author?.name??item.sourceFamily??'Horizon';
  const author=/^anthropic$/i.test(String(rawAuthor).trim())?'Horizon':toHorizonText(String(rawAuthor),true);
  return `${kindLabel} · By ${author}`;
 };

 const renderActiveListRow=(item:any)=>{
  const appConns=getAppConnectors(item);
  const isConnApp=appConns.length>0||hasConnector(item);
  const connected=item.installed&&(appConns.length>0?appConns.some((c:any)=>c.status==='connected'):!isConnApp);
  const title=item.displayLabel??item.name;
  const verified=isVerifiedPlugin(item);
  return <div className="plugin-list-row" key={item._key} onClick={()=>openDetail(item)}>
   <AppBrandIcon item={item}/>
   <div className="plugin-list-info">
    <div className="plugin-list-title-row">
     <strong>{title}</strong>
     {verified&&<CheckCircle2 size={13} className="plugin-verified-icon" aria-label="Verified"/>}
    </div>
    <small className="plugin-list-meta">{getItemMeta(item)}</small>
   </div>
   <div className="plugin-list-actions" onClick={e=>e.stopPropagation()}>
    {item.installed?(
     connected?<span className="app-connected-pill"><CheckCircle2 size={12}/>Connected</span>
     :<button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>void connectInstalled(item,appConns)}>{busy===item.id?'Connecting…':'Connect'}</button>
    ):item.available?(
     <button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>void installAndConnect(item)}>{busy===item.id?'Connecting…':'Connect'}</button>
    ):null}
    <button type="button" className="icon-button" aria-label={`Options for ${title}`} onClick={()=>openDetail(item)}><MoreHorizontal size={15}/></button>
   </div>
  </div>;
 };

 const renderCatalogRow=(item:any)=>{
  if(item._kind==='skill'){
   const skillTitle=String(item.name).replaceAll('-',' ');
   return <div className="directory-list-row" role="button" tabIndex={0} key={item._key} onClick={()=>openDetail(item)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetail(item);}}}>
    <span className="app-brand-icon generic"><BookOpen size={17}/></span>
    <div className="directory-list-info">
     <div className="plugin-list-title-row">
      <strong>{skillTitle}</strong>
      {item.installed&&<span className="app-connected-pill">Connected</span>}
     </div>
     <p className="directory-list-desc">{conciseDesc(item.description||'Reusable workflow skill for Horizon',105,true)}</p>
     <small className="plugin-list-meta">{getItemMeta(item)}</small>
    </div>
    {!item.installed&&(
     <button type="button" className="icon-button directory-row-plus" aria-label={`Add ${skillTitle}`} disabled={!!busy} onClick={e=>{e.stopPropagation();void toggleSkillInstall(item);}}>
      <Plus size={15}/>
     </button>
    )}
   </div>;
  }
  const appConns=getAppConnectors(item);
  const isConnApp=appConns.length>0||hasConnector(item);
  const connected=item.installed&&(appConns.length>0?appConns.some((c:any)=>c.status==='connected'):!isConnApp);
  const title=item.displayLabel??item.name;
  const verified=isVerifiedPlugin(item);
  return <div className="directory-list-row" role="button" tabIndex={0} key={item._key} onClick={()=>openDetail(item)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetail(item);}}}>
   <AppBrandIcon item={item}/>
   <div className="directory-list-info">
    <div className="plugin-list-title-row">
     <strong>{title}</strong>
     {verified&&<CheckCircle2 size={13} className="plugin-verified-icon" aria-label="Verified"/>}
     {connected&&<span className="app-connected-pill">Connected</span>}
    </div>
    <p className="directory-list-desc">{conciseDesc(item.description||`Connect ${title} with Horizon`,105,true)}</p>
    <small className="plugin-list-meta">{getItemMeta(item)}</small>
   </div>
   {!connected&&(
    <button type="button" className="icon-button directory-row-plus" aria-label={item.installed?`Connect ${title}`:`Add ${title}`} disabled={!!busy||(!item.installed&&!item.available)} onClick={e=>{e.stopPropagation();if(item.installed)void connectInstalled(item,appConns);else void installAndConnect(item);}}>
     <Plus size={15}/>
    </button>
   )}
  </div>;
 };

 const handleUploadSubmit=async()=>{
  if(!uploadFile)return;
  await action('upload-plugin',async()=>{
   const lower=uploadFile.name.toLowerCase();
   const form=new FormData();
   form.append('file',uploadFile);
   if(lower.endsWith('.skill')||lower.endsWith('.md')){
    const res=await api('/skills/import',{method:'POST',body:form});
    setNotice(`${res?.name??uploadFile.name} uploaded and enabled.`);
   }else{
    try{
     const res=await api('/plugins/import',{method:'POST',body:form});
     setNotice(`${res?.name??uploadFile.name} uploaded.`);
    }catch{
     const fallbackForm=new FormData();
     fallbackForm.append('file',uploadFile);
     const res=await api('/skills/import',{method:'POST',body:fallbackForm});
     setNotice(`${res?.name??uploadFile.name} uploaded.`);
    }
   }
   setUploadFile(null);
   setSubPage('main');
  });
 };

 const directoryItems=[...all,...standaloneSkills].filter(item=>{
  const text=`${item.displayLabel??item.name??''} ${item.description??''} ${item._category??''} ${(item._variants??[]).map((v:any)=>v.name+' '+(v.description??'')).join(' ')}`.toLowerCase();
  if(dirQuery.trim()&&!text.includes(dirQuery.trim().toLowerCase()))return false;
  if(!matchesTopicFilter(text,dirTopic))return false;
  if(!matchesDepartmentFilter(text,dirDept))return false;
  if(!matchesIndustryFilter(text,dirIndustry))return false;
  if(dirType==='verified'&&!isVerifiedPlugin(item))return false;
  if(dirType==='community'&&isVerifiedPlugin(item))return false;
  return true;
 }).sort((a,b)=>(a.displayLabel??a.name??'').localeCompare(b.displayLabel??b.name??''));

 const activeDirFilterCount=(dirTopic!=='All'?1:0)+(dirDept!=='All'?1:0)+(dirIndustry!=='All'?1:0)+(dirType!=='all'?1:0);

 return <section className="library-page official-plugin-marketplace plugins-centered-page">
  {detailItem&&(
   <PluginDetailsPage
    item={detailItem}
    backLabel={subPage==='directory'?'Directory':'Plugins'}
    appConnectors={getAppConnectors(detailItem)}
    appTools={getAppTools(detailItem)}
    appSkills={getAppSkills(detailItem)}
    relatedItems={relatedItems}
    onSelectRelated={openDetail}
    onBack={closeDetail}
    onInstallAndConnect={installAndConnect}
    onConnect={connectInstalled}
    onSaveTokenAndConnect={saveTokenAndConnect}
    onAuthorizeUrl={authorizeUrl}
    onDisconnect={disconnectConnector}
    onRemove={remove}
    onToggleSkill={toggleSkillInstall}
    onOpenCredentials={(conn?:any)=>{void openSignInSetup(detailItem,conn,conn?.error);}}
    onTry={onTry}
    onShare={(shared:any)=>{void navigator.clipboard?.writeText(location.href);setNotice(`Copied link to ${shared.displayLabel??shared.name}.`);}}
    busy={busy}
   />
  )}

  {!detailItem&&subPage==='upload'&&(
   <div className="plugin-upload-page">
    <div className="plugins-page-header" style={{justifyContent:'flex-start',gap:10}}>
     <button type="button" className="icon-button" aria-label="Back to plugins" onClick={()=>{setUploadFile(null);setSubPage('main');}}><ArrowLeft size={18}/></button>
     <h1>Upload plugin</h1>
    </div>
    <p className="form-note plugin-upload-copy">
     Add a plugin to your workspace from a zip or plugin archive, or a skill from a .skill, .zip, or .md file. Only upload a plugin you trust because Horizon doesn't control what they do.
    </p>
    <div
     className="plugin-upload-dropzone"
     role="button"
     tabIndex={0}
     onClick={()=>uploadInput.current?.click()}
     onDragOver={e=>e.preventDefault()}
     onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files?.[0];if(f)setUploadFile(f);}}
     onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();uploadInput.current?.click();}}}
    >
     <Upload size={26}/>
     <strong>{uploadFile?uploadFile.name:'Choose or drop a plugin file'}</strong>
     <small>{uploadFile?`${Math.max(1,Math.round(uploadFile.size/1024))} KB`:'Supports .zip, .plugin, .skill, or .md'}</small>
     <input ref={uploadInput} type="file" hidden accept=".zip,.plugin,.skill,.md" onChange={e=>{const f=e.target.files?.[0]??null;if(f)setUploadFile(f);}}/>
    </div>
    <div className="plugin-upload-actions">
     <button type="button" className="secondary-button" onClick={()=>{setUploadFile(null);setSubPage('main');}}>Cancel</button>
     <button type="button" className="primary-button" disabled={!uploadFile||busy==='upload-plugin'} onClick={()=>void handleUploadSubmit()}>{busy==='upload-plugin'?'Uploading…':'Upload'}</button>
    </div>
   </div>
  )}

  {!detailItem&&subPage==='directory'&&(()=>{
   const banner=FEATURED_DIRECTORY_BANNERS[dirSlide%FEATURED_DIRECTORY_BANNERS.length];
   const bannerBundle=all.find(b=>banner.match.test(`${b._groupKey??''} ${b.name??''}`));
   const hasDirFilters=Boolean(dirQuery.trim())||activeDirFilterCount>0||dirShowAll!=='none';
   const topConnectors=directoryItems.filter(hasConnector);
   const popularList=directoryItems.filter(i=>i._kind!=='skill').slice(0,6);
   const trendingList=[...directoryItems].reverse().slice(0,6);
   const showList=dirShowAll==='popular'?directoryItems:dirShowAll==='trending'?[...directoryItems].reverse():dirShowAll==='connectors'?topConnectors:directoryItems;
   return <div className="plugin-directory-page">
    <button type="button" className="plugin-back-link" onClick={()=>{if(onNavigate)onNavigate('plugins');else setSubPage('main');}}>
     <ArrowLeft size={14}/><span>Plugins</span>
    </button>
    <div className="plugins-page-header" style={{marginBottom:2}}>
     <div>
      <h1>Directory</h1>
      <p className="form-note" style={{margin:'4px 0 0'}}>Connect Horizon to your favorite apps and data sources.</p>
     </div>
    </div>

    <div className="directory-toolbar-row">
     <label className="directory-search-input"><Search size={15}/><input aria-label="Search plugins & connectors" placeholder="Search plugins & connectors" value={dirQuery} onChange={e=>setDirQuery(e.target.value)}/></label>
     <button type="button" className={`secondary-button directory-filter-trigger ${dirFilterOpen?'selected':''}`} onClick={()=>setDirFilterOpen(o=>!o)}>
      <span>Filter: {activeDirFilterCount>0?`${activeDirFilterCount} active`:'All'}</span>
      <ChevronDown size={13}/>
     </button>
     <div className="dir-add-wrap">
      <button type="button" className="secondary-button directory-add-trigger" onClick={()=>setDirAddOpen(o=>!o)}>
       <Plus size={14}/><span>Add</span><ChevronDown size={13}/>
      </button>
      {dirAddOpen&&(
       <div className="conversation-menu plugins-dropdown-menu" role="menu" aria-label="Directory actions">
        <button type="button" role="menuitem" onClick={()=>{setDirAddOpen(false);setConnForm({name:'',url:'',authMode:'oauth',apiKey:'',clientId:'',clientSecret:''});setModalMode('connector');}}><Plug size={14}/><span>Add custom connector</span></button>
        <button type="button" role="menuitem" onClick={()=>{setDirAddOpen(false);setModalMode('submit-directory');}}><Upload size={14}/><span>Submit to Directory</span></button>
       </div>
      )}
     </div>
    </div>

    {dirFilterOpen&&(
     <div className="directory-filter-panel">
      <div className="directory-filter-top">
       <strong>Filters</strong>
       <button type="button" className="text-action" onClick={()=>{setDirTopic('All');setDirDept('All');setDirIndustry('All');setDirType('all');}}>All categories</button>
      </div>

      <div className="directory-filter-group">
       <label>Topic</label>
       <div className="directory-chip-list">
        {DIRECTORY_TOPICS.map(topic=><button key={topic} type="button" className={`directory-chip ${dirTopic===topic?'selected':''}`} onClick={()=>setDirTopic(topic)}>{topic}</button>)}
       </div>
      </div>

      <div className="directory-filter-group">
       <label>Department</label>
       <div className="directory-chip-list">
        {DIRECTORY_DEPARTMENTS.map(dept=><button key={dept} type="button" className={`directory-chip ${dirDept===dept?'selected':''}`} onClick={()=>setDirDept(dept)}>{dept}</button>)}
       </div>
      </div>

      <div className="directory-filter-group">
       <label>Industry</label>
       <div className="directory-chip-list">
        {DIRECTORY_INDUSTRIES.map(ind=><button key={ind} type="button" className={`directory-chip ${dirIndustry===ind?'selected':''}`} onClick={()=>setDirIndustry(ind)}>{ind}</button>)}
       </div>
      </div>

      <div className="directory-filter-group">
       <label>By Type</label>
       <div className="directory-chip-list">
        {DIRECTORY_TYPES.map(t=><button key={t.id} type="button" className={`directory-chip ${dirType===t.id?'selected':''}`} onClick={()=>setDirType(t.id)}>{t.label}</button>)}
       </div>
      </div>
     </div>
    )}

    {!hasDirFilters&&(
     <div className="directory-hero-wrap">
      <div className="directory-hero-card" style={{background:banner.gradient}}>
       <button type="button" className="directory-hero-arrow left" aria-label="Previous featured plugin" onClick={()=>setDirSlide(s=>(s-1+FEATURED_DIRECTORY_BANNERS.length)%FEATURED_DIRECTORY_BANNERS.length)}><ChevronLeft size={16}/></button>
       <div className="directory-hero-content">
        <div className="directory-hero-title-row">
         <strong>{banner.title}</strong>
         <span className="directory-beta-pill">{banner.badge}</span>
        </div>
        <p>{banner.subtitle}</p>
        <div className="directory-hero-logo">
         {bannerBundle?<AppBrandIcon item={bannerBundle}/>:<img src={`https://www.google.com/s2/favicons?domain=${banner.domain}&sz=64`} alt="" width={28} height={28}/>}
        </div>
        <button type="button" className="directory-explore-btn" onClick={()=>{if(bannerBundle)openDetail(bannerBundle);else setDirQuery(banner.title);}}>Explore the plugin</button>
       </div>
       <button type="button" className="directory-hero-arrow right" aria-label="Next featured plugin" onClick={()=>setDirSlide(s=>(s+1)%FEATURED_DIRECTORY_BANNERS.length)}><ChevronRight size={16}/></button>
      </div>
      <div className="directory-hero-dots" role="tablist" aria-label="Featured plugins">
       {FEATURED_DIRECTORY_BANNERS.map((b,idx)=><button key={b.key} type="button" className={idx===dirSlide?'active':''} aria-label={b.title} onClick={()=>setDirSlide(idx)}/>)}
      </div>
     </div>
    )}

    {hasDirFilters?(
     <div className="plugins-section">
      <div className="plugins-section-heading">
       <h2>{dirShowAll==='popular'?'Popular plugins':dirShowAll==='trending'?'Trending':dirShowAll==='connectors'?'Top connectors':'Matching results'} <span className="directory-count-pill">{showList.length}</span></h2>
       <button type="button" className="directory-show-all" onClick={()=>{setDirShowAll('none');setDirQuery('');setDirTopic('All');setDirDept('All');setDirIndustry('All');setDirType('all');}}>Back to overview</button>
      </div>
      <div className="directory-two-col">{showList.slice(0,60).map(renderCatalogRow)}</div>
      {!showList.length&&<p className="form-note">No matching entries in the directory.</p>}
     </div>
    ):(
     <>
      <div className="plugins-section">
       <div className="plugins-section-heading">
        <h2>Popular plugins</h2>
        <button type="button" className="directory-show-all" onClick={()=>setDirShowAll('popular')}>Show all <ArrowRight size={13}/></button>
       </div>
       <div className="directory-two-col">{popularList.map(renderCatalogRow)}</div>
      </div>

      <div className="plugins-section">
       <div className="plugins-section-heading">
        <h2>Trending <span className="directory-count-pill">{directoryItems.length}</span></h2>
        <button type="button" className="directory-show-all" onClick={()=>setDirShowAll('trending')}>Show all <ArrowRight size={13}/></button>
       </div>
       <div className="directory-two-col">{trendingList.map(renderCatalogRow)}</div>
      </div>

      <div className="plugins-section">
       <div className="plugins-section-heading">
        <h2>Top connectors <span className="directory-count-pill">{topConnectors.length}</span></h2>
        <button type="button" className="directory-show-all" onClick={()=>setDirShowAll('connectors')}>Show all <ArrowRight size={13}/></button>
       </div>
       <div className="directory-two-col">{topConnectors.slice(0,6).map(renderCatalogRow)}</div>
      </div>
     </>
    )}
   </div>;
  })()}

  {!detailItem&&subPage==='main'&&sectionView&&(()=>{
   const listBase=sectionView.kind==='active'
    ?activeItems
    :sectionView.kind==='mostUsed'
    ?mostUsedItems
    :sectionView.kind==='category'
    ?workflowPool.filter(item=>item._category===sectionView.categoryId)
    :sectionView.kind==='workflow'&&workflowTab==='new'
    ?[...workflowPool].reverse()
    :workflowPool;
   const filtered=sectionQuery.trim()
    ?listBase.filter(item=>`${item.displayLabel??item.name??''} ${item.description??''}`.toLowerCase().includes(sectionQuery.trim().toLowerCase()))
    :listBase;
   return <div className="plugin-directory-page">
    <button type="button" className="plugin-back-link" onClick={()=>{setSectionView(null);setSectionQuery('');}}>
     <ArrowLeft size={14}/><span>Plugins</span>
    </button>
    <div className="plugins-page-header" style={{marginBottom:6}}>
     <div style={{display:'flex',alignItems:'center',gap:8}}>
      <h1>{sectionView.title}</h1>
      <span className="directory-count-pill">{filtered.length}</span>
     </div>
    </div>
    <div className="plugins-toolbar-row" style={{marginBottom:16}}>
     <div className="plugins-search-box">
      <Search size={15}/>
      <input aria-label={`Search ${sectionView.title}`} placeholder={`Search ${sectionView.title.toLowerCase()}`} value={sectionQuery} onChange={e=>setSectionQuery(e.target.value)}/>
     </div>
    </div>
    {sectionView.kind==='categories'?(
     <div className="directory-section-groups">
      {POPULAR_CATEGORY_DEFS.map(cat=>{
       const catList=filtered.filter(item=>item._category===cat.id);
       if(!catList.length)return null;
       return <div className="plugins-section" key={cat.id}>
        <div className="plugins-section-heading">
         <h2 style={{display:'flex',alignItems:'center',gap:8}}><CategoryGlyph id={cat.id}/><span>{cat.label}</span><span className="directory-count-pill">{catList.length}</span></h2>
        </div>
        <div className="directory-two-col">{catList.map(renderCatalogRow)}</div>
       </div>;
      })}
     </div>
    ):sectionView.kind==='active'?(
     <div className="plugins-active-list">{filtered.map(renderActiveListRow)}</div>
    ):(
     <div className="directory-two-col">{filtered.map(renderCatalogRow)}</div>
    )}
    {!filtered.length&&<p className="form-note">No matching plugins in this section.</p>}
   </div>;
  })()}

  {!detailItem&&subPage==='main'&&!sectionView&&(
   <>
    <div className="plugins-page-header">
     <h1>Plugins</h1>
     <div className="plugins-header-menu-wrap">
      <button type="button" className="icon-button" aria-label="Plugin options" aria-haspopup="menu" aria-expanded={headerMenuOpen} onClick={()=>setHeaderMenuOpen(o=>!o)}>
       <MoreHorizontal size={18}/>
      </button>
      {headerMenuOpen&&(
       <div className="conversation-menu plugins-dropdown-menu" role="menu" aria-label="Plugin options">
        <button type="button" role="menuitem" onClick={()=>{setHeaderMenuOpen(false);if(onNavigate)onNavigate('directory');else setSubPage('directory');}}>
         <Globe size={15}/><span>Public Directory</span>
        </button>
       </div>
      )}
     </div>
    </div>

    {notice&&<p role="status" className="form-note">{notice}</p>}

    <div className="plugins-toolbar-row">
     <div className="plugins-search-box">
      <Search size={15}/>
      <input aria-label="Search plugins, connectors, and skills" placeholder="Search" value={query} onChange={e=>setQuery(e.target.value)}/>
     </div>

     <div className="plugins-scope-pills" role="tablist" aria-label="Filter type">
      {([['all','All'],['connector','Connectors'],['skills','Skills']] as const).map(([val,label])=>(
       <button key={val} type="button" role="tab" aria-selected={scope===val} className={scope===val?'selected':''} onClick={()=>setScope(val)}>{label}</button>
      ))}
     </div>

     <div className="plugins-filter-wrap">
      <button type="button" className={`icon-button plugins-filter-btn ${trustFilter!=='all'?'active':''}`} aria-label="Filter plugins" aria-haspopup="menu" aria-expanded={filterMenuOpen} onClick={()=>setFilterMenuOpen(o=>!o)}>
       <ThreeLineFilterIcon/>
      </button>
      {filterMenuOpen&&(
       <div className="conversation-menu plugins-dropdown-menu" role="menu" aria-label="Plugin source filter">
        <button type="button" role="menuitemradio" aria-checked={trustFilter==='all'} onClick={()=>{setTrustFilter('all');setFilterMenuOpen(false);}}>
         <span>All</span>{trustFilter==='all'&&<Check size={14} className="menu-check"/>}
        </button>
        <button type="button" role="menuitemradio" aria-checked={trustFilter==='verified'} onClick={()=>{setTrustFilter('verified');setFilterMenuOpen(false);}}>
         <span>Verified</span>{trustFilter==='verified'&&<Check size={14} className="menu-check"/>}
        </button>
        <button type="button" role="menuitemradio" aria-checked={trustFilter==='community'} onClick={()=>{setTrustFilter('community');setFilterMenuOpen(false);}}>
         <span>Community</span>{trustFilter==='community'&&<Check size={14} className="menu-check"/>}
        </button>
       </div>
      )}
     </div>

     <div className="plugins-add-wrap">
      <button type="button" className="plugins-add-solid" aria-haspopup="menu" aria-expanded={addMenuOpen} onClick={()=>setAddMenuOpen(o=>!o)}>
       <span>Add</span><ChevronDown size={13}/>
      </button>
      {addMenuOpen&&(
       <div className="conversation-menu plugins-dropdown-menu" role="menu" aria-label="Add plugin or connector">
        <button type="button" role="menuitem" onClick={()=>{setAddMenuOpen(false);setUploadFile(null);setSubPage('upload');}}><Upload size={14}/><span>Upload plugin</span></button>
        <button type="button" role="menuitem" onClick={()=>{setAddMenuOpen(false);setConnForm({name:'',url:'',authMode:'oauth',apiKey:'',clientId:'',clientSecret:''});setModalMode('connector');}}><Plug size={14}/><span>Add custom connector</span></button>
        <button type="button" role="menuitem" onClick={()=>{setAddMenuOpen(false);setPluginForm({name:'',description:'',instructions:''});setModalMode('create-plugin');}}><Puzzle size={14}/><span>Create a plugin</span></button>
        <button type="button" role="menuitem" onClick={()=>{setAddMenuOpen(false);onTry?.('Help me build a new Horizon plugin or skill. Ask me what workflow and tools I want it to include.');}}><Sparkles size={14}/><span>Create with Horizon</span></button>
        <button type="button" role="menuitem" onClick={()=>{setAddMenuOpen(false);setMarketUrl('');setMarketPreview(null);setMarketSelected([]);setModalMode('marketplace');}}><Store size={14}/><span>Add marketplace</span></button>
       </div>
      )}
     </div>
    </div>

    <div className="plugins-section">
     <div className="plugins-section-heading">
      <h2>Your plugins</h2>
      {activeItems.length>4&&<button type="button" className="directory-show-all" onClick={()=>{setSectionQuery('');setSectionView({kind:'active',title:'Your plugins'});}}>Show all <ArrowRight size={13}/></button>}
     </div>
     {activeItems.length>0?(
      <>
       <div className="plugins-active-list">{activeItems.slice(0,4).map(renderActiveListRow)}</div>
       {activeItems.length>4&&<button type="button" className="plugins-more-caption" onClick={()=>{setSectionQuery('');setSectionView({kind:'active',title:'Your plugins'});}}>Show {activeItems.length-4} more</button>}
      </>
     ):(
      <p className="form-note" style={{margin:'4px 0 0'}}>No plugins added to your account yet.</p>
     )}
    </div>

    <div className="plugins-section">
     <div className="plugins-section-heading">
      <h2>Most used</h2>
      <button type="button" className="directory-show-all" onClick={()=>{setSectionQuery('');setSectionView({kind:'mostUsed',title:'Most used'});}}>Show all <ArrowRight size={13}/></button>
     </div>
     <div className="directory-two-col">{mostUsedItems.slice(0,6).map(renderCatalogRow)}</div>
    </div>

    <div className="plugins-section">
     <div className="plugins-section-heading">
      <h2>Popular workflows</h2>
      <div style={{display:'flex',alignItems:'center',gap:12}}>
       <div className="plugins-workflow-tabs" role="tablist" aria-label="Popular workflow tabs">
        {([['trending','Trending'],['new','New']] as const).map(([val,label])=>(
         <button key={val} type="button" role="tab" aria-selected={workflowTab===val} className={workflowTab===val?'selected':''} onClick={()=>setWorkflowTab(val)}>{label}</button>
        ))}
       </div>
       <button type="button" className="directory-show-all" onClick={()=>{setSectionQuery('');setSectionView({kind:'workflow',title:workflowTab==='new'?'New plugins':'Popular workflows'});}}>Show all <ArrowRight size={13}/></button>
      </div>
     </div>
     <div className="directory-two-col">{workflowItems.slice(0,6).map(renderCatalogRow)}</div>
    </div>

    <div className="plugins-section">
     <div className="plugins-section-heading">
      <h2>Categories</h2>
      <button type="button" className="directory-show-all" onClick={()=>{setSectionQuery('');setSectionView({kind:'categories',title:'All categories'});}}>Show all <ArrowRight size={13}/></button>
     </div>
     <div className="plugins-categories-grid">
      {POPULAR_CATEGORY_DEFS.map(cat=>(
       <button key={cat.id} type="button" className={`plugin-category-pill ${selectedCategory===cat.id?'selected':''}`} onClick={()=>{setSelectedCategory(cat.id);setSectionQuery('');setSectionView({kind:'category',title:cat.label,categoryId:cat.id});}}>
        <CategoryGlyph id={cat.id}/>
        <span>{cat.label}</span>
       </button>
      ))}
     </div>
    </div>
   </>
  )}

  {modalMode==='connector'&&(
   <SettingsDialog title="Add custom connector" onClose={()=>setModalMode('')}>
    <form className="settings-edit-form connector-editor" onSubmit={async event=>{
     event.preventDefault();
     await action('save-connector',async()=>{
      const body:any={...connForm};
      if(!body.apiKey)delete body.apiKey;
      if(!body.clientSecret)delete body.clientSecret;
      await api('/connectors',{method:'POST',body:JSON.stringify(body)});
      setModalMode('');
      setNotice(`${connForm.name} connector added.`);
     });
    }}>
     <label>Name<input value={connForm.name} onChange={e=>setConnForm({...connForm,name:e.target.value})} placeholder="My MCP server" required/></label>
     <label>MCP server URL<input value={connForm.url} onChange={e=>setConnForm({...connForm,url:e.target.value})} placeholder="https://example.com/mcp" required/></label>
     <label>Authentication<select value={connForm.authMode} onChange={e=>setConnForm({...connForm,authMode:e.target.value})}><option value="oauth">Browser authorization (OAuth)</option><option value="bearer">API key / bearer token</option><option value="none">No authentication</option></select></label>
     {connForm.authMode==='bearer'&&<label>API key<input type="password" autoComplete="off" value={connForm.apiKey} onChange={e=>setConnForm({...connForm,apiKey:e.target.value})} placeholder="Enter access token"/></label>}
     <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setModalMode('')}>Cancel</button><button className="primary-button" disabled={!!busy}>{busy==='save-connector'?'Saving…':'Add connector'}</button></div>
    </form>
   </SettingsDialog>
  )}

  {modalMode==='create-plugin'&&(
   <SettingsDialog title="Create a plugin" onClose={()=>setModalMode('')}>
    <form className="settings-edit-form" onSubmit={async event=>{
     event.preventDefault();
     await action('create-plugin',async()=>{
      await api('/plugins/custom',{method:'POST',body:JSON.stringify(pluginForm)});
      setModalMode('');
      setNotice(`${pluginForm.name} created.`);
     });
    }}>
     <label>Name<input required pattern="[a-z0-9][a-z0-9-]{0,79}" placeholder="my-plugin" title="Lowercase letters, numbers and hyphens" maxLength={80} value={pluginForm.name} onChange={e=>setPluginForm({...pluginForm,name:e.target.value})}/></label>
     <label>Description<input required maxLength={2000} value={pluginForm.description} onChange={e=>setPluginForm({...pluginForm,description:e.target.value})}/></label>
     <label>Instructions<textarea required maxLength={100000} rows={6} value={pluginForm.instructions} onChange={e=>setPluginForm({...pluginForm,instructions:e.target.value})}/></label>
     <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setModalMode('')}>Cancel</button><button className="primary-button" disabled={!!busy}>{busy==='create-plugin'?'Creating…':'Create plugin'}</button></div>
    </form>
   </SettingsDialog>
  )}

  {modalMode==='marketplace'&&(
   <SettingsDialog title="Add marketplace" onClose={()=>setModalMode('')}>
    <form className="settings-edit-form" onSubmit={async event=>{
     event.preventDefault();
     if(!marketPreview){
      await action('preview-marketplace',async()=>{
       const value=await api('/skills/ecosystem/import/preview',{method:'POST',body:JSON.stringify({url:marketUrl,kind:'plugins'})});
       if(value?.supported){
        setMarketPreview(value);
        setMarketSelected(value.items.length===1&&value.items[0].available?[value.items[0].id]:[]);
       }else{
        await api('/plugins/import/github',{method:'POST',body:JSON.stringify({url:marketUrl})});
        setModalMode('');
        setNotice('Marketplace imported.');
       }
      });
     }else{
      await action('install-marketplace',async()=>{
       for(const id of marketSelected)await api('/plugins/catalog/'+encodeURIComponent(id)+'/install',{method:'POST'});
       setModalMode('');
       setNotice('Installed selected marketplace plugins.');
      });
     }
    }}>
     <label>Marketplace or GitHub repository URL<input type="url" required placeholder="https://github.com/owner/repository" value={marketUrl} onChange={e=>{setMarketUrl(e.target.value);setMarketPreview(null);setMarketSelected([]);}}/></label>
     {marketPreview&&<section><p className="form-note">{marketPreview.message}</p><div className="skill-import-options" style={{maxHeight:240,overflowY:'auto'}}>{marketPreview.items.map((item:any)=><label key={item.id} className="settings-row"><input type="checkbox" disabled={!item.available||marketSelected.length>=25&&!marketSelected.includes(item.id)} checked={marketSelected.includes(item.id)} onChange={e=>setMarketSelected(cur=>e.target.checked?[...cur,item.id]:cur.filter(id=>id!==item.id))}/><span>{item.name}</span></label>)}</div></section>}
     <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setModalMode('')}>Cancel</button><button className="primary-button" disabled={!!busy||(!!marketPreview&&!marketSelected.length)}>{marketPreview?'Install selected':'Add marketplace'}</button></div>
    </form>
   </SettingsDialog>
  )}

  {modalMode==='submit-directory'&&(
   <SettingsDialog title="Submit to Directory" onClose={()=>setModalMode('')}>
    <form className="settings-edit-form" onSubmit={event=>{
     event.preventDefault();
     setModalMode('');
     setNotice(`Submitted ${submitForm.name} to the Public Directory for review.`);
     setSubmitForm({name:'',url:'',category:'Productivity',description:''});
    }}>
     <label>Plugin or connector name<input required value={submitForm.name} onChange={e=>setSubmitForm({...submitForm,name:e.target.value})} placeholder="Acme Assistant"/></label>
     <label>URL or repository<input type="url" required value={submitForm.url} onChange={e=>setSubmitForm({...submitForm,url:e.target.value})} placeholder="https://example.com/mcp"/></label>
     <label>Topic<select value={submitForm.category} onChange={e=>setSubmitForm({...submitForm,category:e.target.value})}>{DIRECTORY_TOPICS.filter(t=>t!=='All').map(t=><option key={t} value={t}>{t}</option>)}</select></label>
     <label>Description<textarea rows={4} required value={submitForm.description} onChange={e=>setSubmitForm({...submitForm,description:e.target.value})} placeholder="Describe what your plugin or connector does"/></label>
     <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setModalMode('')}>Cancel</button><button className="primary-button">Submit to Directory</button></div>
    </form>
   </SettingsDialog>
  )}

  {modalMode==='auth-connect'&&authModalItem&&(
   <SettingsDialog title={`Connect ${authModalItem.displayLabel??authModalItem.name}`} onClose={()=>setModalMode('')}>
    <form className="settings-edit-form" onSubmit={async event=>{
     event.preventDefault();
     await action('auth-connect',async()=>{
      if(authCreds.providerId){
       if(authCreds.clientId.trim()||authCreds.clientSecret.trim()||authCreds.apiKey.trim()){
        await api('/oauth-credentials/'+encodeURIComponent(authCreds.providerId),{
         method:'POST',
         body:JSON.stringify({
          ...(authCreds.clientId.trim()?{clientId:authCreds.clientId.trim()}:{}),
          ...(authCreds.clientSecret.trim()?{clientSecret:authCreds.clientSecret.trim()}:{}),
          ...(authCreds.apiKey.trim()?{apiKey:authCreds.apiKey.trim()}:{})
         })
        });
       }
       if(authCreds.mode==='oauth'){
        const res=await api('/oauth-credentials/'+encodeURIComponent(authCreds.providerId)+'/authorize',{method:'POST'}).catch(()=>null);
        if(res?.authorizationUrl){
         setModalMode('');
         awaitingOAuth.current=true;
         await openConnectorAuthorization(res.authorizationUrl);
         setNotice(`Finish signing in to ${authCreds.providerName} in your browser.`);
         return;
        }
       }
      }
      if(authConnTarget?.id){
       if(authCreds.apiKey.trim()){
        await api('/connectors',{method:'POST',body:JSON.stringify({id:authConnTarget.id,name:authConnTarget.name,url:authCreds.mcpUrl||authConnTarget.url,authMode:'bearer',apiKey:authCreds.apiKey.trim()})});
       }
       const res=await api('/connectors/'+encodeURIComponent(authConnTarget.id)+'/connect',{method:'POST'});
       if(res?.authorizationUrl){
        setModalMode('');
        awaitingOAuth.current=true;
        await openConnectorAuthorization(res.authorizationUrl);
        setNotice(`Finish signing in to ${authModalItem.displayLabel??authModalItem.name} in your browser.`);
        return;
       }
      }else if(authCreds.mcpUrl.trim()){
       const saved=await api('/connectors',{method:'POST',body:JSON.stringify({name:authModalItem.displayLabel??authModalItem.name,url:authCreds.mcpUrl.trim(),authMode:authCreds.mode,...(authCreds.apiKey.trim()?{apiKey:authCreds.apiKey.trim()}:{}),...(authCreds.clientId.trim()?{clientId:authCreds.clientId.trim()}:{}),...(authCreds.clientSecret.trim()?{clientSecret:authCreds.clientSecret.trim()}:{})})});
       if(saved?.id){
        const res=await api('/connectors/'+encodeURIComponent(saved.id)+'/connect',{method:'POST'});
        if(res?.authorizationUrl){
         setModalMode('');
         awaitingOAuth.current=true;
         await openConnectorAuthorization(res.authorizationUrl);
         return;
        }
       }
      }
      setModalMode('');
     });
    }}>
     {authCreds.error&&<p className="form-note" style={{color:'var(--danger,#b95245)',margin:'0 0 6px'}}>{authCreds.error}</p>}
     {!authConnTarget?.url&&(
      <label>MCP server URL<input type="url" required placeholder="https://example.com/mcp" value={authCreds.mcpUrl} onChange={e=>setAuthCreds({...authCreds,mcpUrl:e.target.value})}/></label>
     )}
     <label>Authentication method
      <select value={authCreds.mode} onChange={e=>setAuthCreds({...authCreds,mode:e.target.value as 'oauth'|'bearer'})}>
       <option value="oauth">Browser Sign-In (OAuth 2.0)</option>
       <option value="bearer">API Key / Access Token</option>
      </select>
     </label>
     {authCreds.mode==='oauth'?(
      <>
       <label>OAuth Client ID<input required={!authCreds.clientId} placeholder={`Enter ${authCreds.providerName} Client ID`} value={authCreds.clientId} onChange={e=>setAuthCreds({...authCreds,clientId:e.target.value})}/></label>
       <label>OAuth Client Secret<input type="password" autoComplete="off" placeholder="Enter Client Secret (leave blank if saved)" value={authCreds.clientSecret} onChange={e=>setAuthCreds({...authCreds,clientSecret:e.target.value})}/></label>
       <div className="plugin-spec-url" style={{marginTop:4}}>
        <small style={{color:'var(--muted)'}}>Redirect URI:</small>
        <code>{window.location.origin}/api/connectors/oauth/callback</code>
       </div>
      </>
     ):(
      <label>API Key / Token<input type="password" required autoComplete="off" placeholder={`Paste ${authCreds.providerName} API key`} value={authCreds.apiKey} onChange={e=>setAuthCreds({...authCreds,apiKey:e.target.value})}/></label>
     )}
     <div className="dialog-actions">
      {authCreds.providerId&&<button type="button" className="text-action" style={{marginRight:'auto'}} onClick={()=>{setModalMode('');onOpenSettings?.('credentials');}}>Open Credentials Settings</button>}
      <button type="button" className="secondary-button" onClick={()=>setModalMode('')}>Cancel</button>
      <button className="primary-button" disabled={!!busy}>{busy==='auth-connect'?'Authorizing…':'Authorize & Sign in'}</button>
     </div>
    </form>
   </SettingsDialog>
  )}

  </section>;
}
