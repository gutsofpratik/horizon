export const FEATURED_DIRECTORY_BANNERS=[
 {
  key:'workday',
  title:'Sana from Workday',
  badge:'Beta',
  subtitle:'Bring Workday agents, data, and actions into Horizon',
  match:/workday|sana/i,
  gradient:'linear-gradient(135deg,#f3f5f1 0%,#e5ece6 52%,#cedad3 100%)',
  domain:'workday.com',
  fallbackLabel:'W'
 },
 {
  key:'notion',
  title:'Notion',
  badge:'Verified',
  subtitle:'Search docs, update databases, and collaborate across your workspace',
  match:/\bnotion\b/i,
  gradient:'linear-gradient(135deg,#f5f4f0 0%,#eceae2 55%,#dcd8cc 100%)',
  domain:'notion.so',
  fallbackLabel:'N'
 },
 {
  key:'figma',
  title:'Figma',
  badge:'Verified',
  subtitle:'Inspect designs, extract tokens, and turn components into production code',
  match:/\bfigma\b/i,
  gradient:'linear-gradient(135deg,#f4f2f8 0%,#eae4f3 55%,#d9d0ea 100%)',
  domain:'figma.com',
  fallbackLabel:'F'
 },
 {
  key:'google-drive',
  title:'Google Drive',
  badge:'Verified',
  subtitle:'Search, read, and reference your Drive files directly inside chat',
  match:/google[-_ ]?drive/i,
  gradient:'linear-gradient(135deg,#f1f5f9 0%,#e3ecf5 55%,#cfe0ef 100%)',
  domain:'drive.google.com',
  fallbackLabel:'G'
 }
];

export const ACTIVE_FEATURED_DEFS=[
 {key:'adobe',label:'Adobe',category:'Creativity & Design',match:/\badobe\b/i,desc:'Create, edit, and review designs with Adobe',type:'Connector · By Adobe Inc.'},
 {key:'figma',label:'Figma',category:'Creativity & Design',match:/\bfigma\b/i,desc:'Inspect designs, extract tokens, and generate UI code',type:'Connector · By Figma'},
 {key:'gmail',label:'Gmail',category:'Google',match:/\bgmail\b/i,desc:'Search, draft, and organize emails cleanly',type:'Connector · By Google'},
 {key:'google-drive',label:'Google Drive',category:'Google',match:/google[-_ ]?drive/i,desc:'Search, read, and upload files instantly',type:'Connector · By Google'}
];

export const MOST_USED_DEFS=[
 {key:'google-calendar',label:'Google Calendar',category:'Google',match:/google[-_ ]?calendar/i,desc:'Manage your schedule and coordinate meetings effortlessly',type:'Connector · By Google'},
 {key:'microsoft-365',label:'Microsoft 365',category:'Productivity',match:/^(?:outlook|teams|sharepoint|microsoft|office|dataverse)/i,desc:'Connect your Outlook mail, calendar, and files to Horizon',type:'Connector · By Microsoft'},
 {key:'google-sheets',label:'Google Sheets',category:'Google',match:/google[-_ ]?sheets/i,desc:'Read, analyze, and update your spreadsheets',type:'Connector · By Google'},
 {key:'canva',label:'Canva',category:'Creativity & Design',match:/\bcanva\b/i,desc:'Search, create, autofill, and export Canva designs',type:'Connector · By Canva'},
 {key:'slack',label:'Slack',category:'Productivity',match:/\bslack\b/i,desc:'Send messages, create canvases, and fetch Slack data',type:'Connector · By Slack'},
 {key:'google-docs',label:'Google Docs',category:'Google',match:/google[-_ ]?docs/i,desc:'Edit, comment on, and summarize your documents',type:'Connector · By Google'},
 {key:'atlassian',label:'Atlassian',category:'Productivity',match:/\batlassian\b|jira|confluence/i,desc:'Search, read and update Jira, Confluence, and Bitbucket',type:'Connector · By Atlassian'},
 {key:'superpowers',label:'Superpowers',category:'AI Tools',match:/\bsuperpowers\b/i,desc:'Core skills library for TDD, debugging, and planning in Horizon',type:'Hook & skills · obra/superpowers'},
 {key:'google-slides',label:'Google Slide',category:'Google',match:/google[-_ ]?slides?/i,desc:'Read, edit, and add slides to your presentations',type:'Connector · By Google'},
 {key:'shopify',label:'Shopify',category:'Business & Tools',match:/\bshopify\b/i,desc:'Build, manage, and analyze your Shopify store',type:'Connector · By Shopify'},
 {key:'frontend-design',label:'Frontend Design',category:'Creativity & Design',match:/frontend[-_ ]?design/i,desc:'Frontend design skill for UI/UX implementation',type:'Skill · Horizon Official'},
 {key:'hubspot',label:'HubSpot',category:'Business & Tools',match:/\bhubspot\b/i,desc:'CRM context for every answer, insight, and action',type:'Connector · By HubSpot'}
];

export const POPULAR_CATEGORY_DEFS=[
 {id:'Google',label:'Google'},
 {id:'AI Tools',label:'AI Tools'},
 {id:'Creativity & Design',label:'Creativity & Design'},
 {id:'Productivity',label:'Productivity'},
 {id:'Database & Development',label:'Database & Development'},
 {id:'Business & Tools',label:'Business & Tools'},
 {id:'Security & Monitoring',label:'Security & Monitoring'},
 {id:'Communication',label:'Communication'},
 {id:'Finance',label:'Finance'},
 {id:'Automation',label:'Automation'}
];

export const DIRECTORY_TOPICS=[
 'All',
 'Model and agent APIs',
 'Automation workflow',
 'Books',
 'History',
 'Settings',
 'Code',
 'Computing',
 'Contact and leads',
 'Courses and lessons',
 'Database',
 'Dependency and packages',
 'Design and media',
 'Economic',
 'Education',
 'Email and messages',
 'Event and tickets',
 'Files and document',
 'Finance',
 'Health and exercise data',
 'Language',
 'Law',
 'Logs and error',
 'Max',
 'Medicine',
 'Music and podcast',
 'Notes and memory',
 'Paper and article',
 'Philosophy and religion',
 'Political and government',
 'Problem and puzzles',
 'Request',
 'Recipe and meals',
 'Reference doc',
 'Science',
 'Server and cloud',
 'Ticket and tax',
 'Trips',
 'Websites'
] as const;

export const DIRECTORY_DEPARTMENTS=[
 'All',
 'Customer support',
 'Data',
 'Design',
 'Engineering',
 'Finance',
 'HR',
 'IT and Security',
 'Legal',
 'Marketing',
 'Operation',
 'Product and sales'
] as const;

export const DIRECTORY_INDUSTRIES=[
 'All',
 'Agents & AI',
 'Healthcare & Life Sciences',
 'Financial Services',
 'Retail & E-commerce',
 'Media & Entertainment',
 'Education & Research',
 'Software & Cloud',
 'Engineering & Manufacturing',
 'Government & Legal',
 'Everyday Life'
] as const;

export const DIRECTORY_TYPES=[
 {id:'all',label:'All'},
 {id:'trending',label:'Trending'},
 {id:'new',label:'New'},
 {id:'verified',label:'Verified'},
 {id:'community',label:'Community in chat and desktop extension'}
] as const;

export function toHorizonText(text:string,preserveOwnName=false):string{
 let out=String(text??'').replace(/\bClaude\s+Code\b/gi,'Horizon').replace(/\bClaude\.ai\b/gi,'Horizon');
 if(!preserveOwnName){
  out=out.replace(/\bClaude\b/gi,'Horizon').replace(/\bAnthropic\b/gi,'Horizon');
 }else{
  out=out.replace(/\b(in|into|for|with|from|to)\s+Claude\b/gi,'$1 Horizon').replace(/\bClaude\s+(skills|plugins?|extensions?|desktop|chat)\b/gi,'Horizon $1');
 }
 return out.trim();
}

export function conciseDesc(text:string,max=115,preserveOwnName=false):string{
 const clean=toHorizonText(text,preserveOwnName).replace(/\s+/g,' ').trim();
 if(!clean)return '';
 const first=clean.split(/(?<=[.!?])\s+/)[0]??clean;
 const base=first.length<=max?first:clean.slice(0,max-1).trimEnd()+'…';
 return base;
}

export function isVerifiedPlugin(item:any):boolean{
 if(item?.local||item?.sourceFamily==='Personal'||item?.kind==='skill'&&!item?.officialPluginId)return false;
 const src=String(item?.source??item?.registry??item?.author?.name??item?.sourceFamily??'').toLowerCase();
 if(/community|custom|user|local/.test(src))return false;
 return Boolean(item?.verified!==false&&(item?._variants||item?.officialPluginId||item?.sourceUrl||item?.kind==='connector'));
}

export function resolveFeaturedBundle(def:{key:string;label:string;category:string;match:RegExp;desc?:string;type?:string},bundles:any[]):any{
 const exact=bundles.find(b=>b._groupKey===def.key);
 if(exact)return {...exact,displayLabel:def.label,_subMeta:def.type,description:exact.description||def.desc||`Connect ${def.label} with Horizon`};
 const matched=bundles.find(b=>def.match.test(`${b._groupKey??''} ${b.name??''} ${b.description??''}`));
 if(matched)return {...matched,displayLabel:def.label,_subMeta:def.type,description:matched.description||def.desc||`Connect ${def.label} with Horizon`};
 return {
  id:'curated:'+def.key,
  _key:'curated:'+def.key,
  _groupKey:def.key,
  _category:def.category,
  _variants:[],
  name:def.label,
  displayLabel:def.label,
  _subMeta:def.type,
  description:def.desc??`Connect ${def.label} with Horizon`,
  installed:false,
  available:false,
  verified:true
 };
}

export function matchesTopicFilter(text:string,topic:string):boolean{
 if(topic==='All')return true;
 const t=topic.toLowerCase();
 if(text.includes(t))return true;
 const keywords:Record<string,RegExp>={
  'model and agent apis':/\b(model|agent|openai|claude|anthropic|hugging|together|pydantic|llm|ai|mcp)\b/i,
  'automation workflow':/\b(workflow|automation|zapier|n8n|trigger|schedule|temporal|hookify)\b/i,
  books:/\b(book|read|library|epub|pdf)\b/i,
  history:/\b(history|archive|log|audit|timeline)\b/i,
  settings:/\b(setting|config|preference|setup)\b/i,
  code:/\b(code|git|github|gitlab|lsp|typescript|python|rust|java|dev|sdk)\b/i,
  computing:/\b(compute|cloud|docker|server|aws|azure|cloudflare)\b/i,
  'contact and leads':/\b(crm|lead|contact|hubspot|salesforce|apollo|clay|lusha)\b/i,
  'courses and lessons':/\b(course|lesson|coursera|learn|tutor|education)\b/i,
  database:/\b(database|sql|postgres|mongo|redis|supabase|neon|bigquery|snowflake|clickhouse|pinecone)\b/i,
  'dependency and packages':/\b(package|npm|cargo|pip|dependency|context7|sonarqube|sonatype)\b/i,
  'design and media':/\b(design|figma|canva|adobe|media|video|image|frontend|ui|cloudinary|remotion|heygen)\b/i,
  economic:/\b(econom|finance|market|equity|stripe|carta|quickbooks|vanguard|blackrock)\b/i,
  education:/\b(educat|course|learn|study|zotero|math|proof)\b/i,
  'email and messages':/\b(email|mail|gmail|outlook|slack|discord|telegram|message|teams)\b/i,
  'event and tickets':/\b(calendar|event|ticket|jira|linear|asana|servicenow)\b/i,
  'files and document':/\b(file|drive|doc|docs|sheet|sheets|slide|slides|dropbox|box|sharepoint|notion|pdf)\b/i,
  finance:/\b(finance|stripe|paypal|quickbooks|invoice|tax|receipt|carta|bank|airwallex|sumup|vanguard)\b/i,
  'health and exercise data':/\b(health|fitness|exercise|bio|medical)\b/i,
  language:/\b(language|translat|grammar|lsp|text)\b/i,
  law:/\b(law|legal|legalzoom|compliance|vanta|contract)\b/i,
  'logs and error':/\b(log|error|sentry|datadog|grafana|dynatrace|langfuse|logfire)\b/i,
  max:/\b(max|power|superpowers)\b/i,
  medicine:/\b(medicine|medical|life-science|bio|boltz|clinical)\b/i,
  'music and podcast':/\b(music|spotify|audio|podcast)\b/i,
  'notes and memory':/\b(note|notion|memory|remember|granola|obsidian)\b/i,
  'paper and article':/\b(paper|article|consensus|zotero|research|publication)\b/i,
  'philosophy and religion':/\b(philosophy|religion|ethics)\b/i,
  'political and government':/\b(gov|government|govtribe|policy|public)\b/i,
  'problem and puzzles':/\b(math|olympiad|proof|puzzle|problem)\b/i,
  request:/\b(request|http|api|postman|graphql|apollo)\b/i,
  'recipe and meals':/\b(recipe|meal|food|nutrition)\b/i,
  'reference doc':/\b(doc|docs|reference|context7|wiki|confluence)\b/i,
  science:/\b(science|research|boltz|ngs|biology|consensus|math)\b/i,
  'server and cloud':/\b(server|cloud|aws|azure|gcp|cloudflare|vercel|netlify|railway|render|docker)\b/i,
  'ticket and tax':/\b(ticket|tax|jira|linear|receipt|quickbooks|zendesk|intercom)\b/i,
  trips:/\b(trip|travel|map|mapbox|location)\b/i,
  websites:/\b(web|website|browser|chrome|wix|wordpress|lovable|firecrawl|tavily)\b/i
 };
 return keywords[t]?.test(text)??false;
}

export function matchesDepartmentFilter(text:string,dept:string):boolean{
 if(dept==='All')return true;
 const map:Record<string,RegExp>={
  'Customer support':/\b(support|zendesk|intercom|servicenow|ticket|help)\b/i,
  Data:/\b(data|analytics|sql|postgres|bigquery|snowflake|databricks|looker|posthog|mixpanel|amplitude)\b/i,
  Design:/\b(design|figma|canva|adobe|ui|frontend|creativ|cloudinary)\b/i,
  Engineering:/\b(engineer|code|github|gitlab|git|dev|sdk|vercel|cloudflare|docker|aws|azure|linear|jira)\b/i,
  Finance:/\b(finance|stripe|quickbooks|paypal|carta|vanguard|blackrock|invoice|tax|receipt)\b/i,
  HR:/\b(hr|people|recruit|onboarding|calendar|slack|teams)\b/i,
  'IT and Security':/\b(security|auth0|vanta|crowdstrike|sentry|datadog|grafana|semgrep|sonarqube|zscaler)\b/i,
  Legal:/\b(legal|legalzoom|law|compliance|contract|policy|vanta)\b/i,
  Marketing:/\b(marketing|hubspot|salesforce|postiz|analytics|ads|shopify|apollo)\b/i,
  Operation:/\b(operation|asana|monday|notion|airtable|zapier|atlassian|shippo)\b/i,
  'Product and sales':/\b(product|sales|hubspot|salesforce|crm|clay|pendo|apollo|shopify|stripe)\b/i
 };
 return map[dept]?.test(text)??text.includes(dept.toLowerCase());
}

export function matchesIndustryFilter(text:string,industry:string):boolean{
 if(industry==='All')return true;
 const map:Record<string,RegExp>={
  'Agents & AI':/\b(agent|ai|claude|openai|huggingface|together|pydantic|atomic|superpowers|context7|langfuse)\b/i,
  'Healthcare & Life Sciences':/\b(health|life-science|bio|boltz|ngs|medicine|clinical)\b/i,
  'Financial Services':/\b(finance|stripe|paypal|quickbooks|carta|vanguard|blackrock|airwallex|sumup|equity)\b/i,
  'Retail & E-commerce':/\b(shopify|amazon|shippo|commerce|store|retail|liquid|stripe)\b/i,
  'Media & Entertainment':/\b(spotify|figma|canva|adobe|media|music|video|heygen|remotion|cloudinary)\b/i,
  'Education & Research':/\b(coursera|consensus|zotero|education|research|math|study)\b/i,
  'Software & Cloud':/\b(github|gitlab|vercel|cloudflare|aws|azure|google cloud|docker|database|code|sdk)\b/i,
  'Engineering & Manufacturing':/\b(unity|unreal|cad|atlassian|jira|monday|hardware|amd)\b/i,
  'Government & Legal':/\b(gov|govtribe|legal|legalzoom|law|vanta|compliance)\b/i,
  'Everyday Life':/\b(gmail|google calendar|google drive|google docs|spotify|calendar|notes|mail|dropbox|zoom|recipe|trip)\b/i
 };
 return map[industry]?.test(text)??text.includes(industry.toLowerCase());
}
