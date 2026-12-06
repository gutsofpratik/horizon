export function ProviderLogo({name='',publisher=''}:{name?:string;publisher?:string}){
 const key=(publisher+' '+name).toLowerCase();
 if(/qwen|alibaba/.test(key)){
  return <span className="provider-logo qwen" title="Qwen"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l7.5 4.3v9.4L12 21l-7.5-4.3V7.3L12 3z"/><circle cx="12" cy="12" r="3.2"/></svg></span>;
 }
 if(/nvidia|nemotron/.test(key)){
  return <span className="provider-logo nvidia" title="NVIDIA"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12c2.5-4.5 6.5-6.5 11-5.5 3 .7 5 3 5 5.5s-2 4.8-5 5.5c-4.5 1-8.5-1-11-5.5z"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/></svg></span>;
 }
 if(/meta|llama/.test(key)){
  return <span className="provider-logo meta" title="Meta"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 15c0-4 2.5-7 5-7 2 0 3 2.5 3 4s1 4 3 4c2.5 0 5-3 5-7s-2.5-5-4.5-5c-2.2 0-3.5 2.5-3.5 4"/></svg></span>;
 }
 if(/openai|gpt|chatgpt/.test(key)){
  return <span className="provider-logo openai" title="OpenAI"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M5.1 8l13.8 8M18.9 8L5.1 16"/></svg></span>;
 }
 if(/anthropic|claude/.test(key)){
  return <span className="provider-logo anthropic" title="Anthropic"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8.5 18L12 6l3.5 12M9.5 14h5"/></svg></span>;
 }
 if(/google|gemma|gemini/.test(key)){
  return <span className="provider-logo google" title="Google"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/></svg></span>;
 }
 if(/mistral/.test(key)){
  return <span className="provider-logo mistral" title="Mistral"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="4" y="5" width="4" height="4"/><rect x="16" y="5" width="4" height="4"/><rect x="4" y="10" width="7" height="4"/><rect x="13" y="10" width="7" height="4"/><rect x="4" y="15" width="4" height="4"/><rect x="10" y="15" width="4" height="4"/><rect x="16" y="15" width="4" height="4"/></svg></span>;
 }
 if(/deepseek/.test(key)){
  return <span className="provider-logo deepseek" title="DeepSeek"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="8"/><path d="M8 13c1.5-2.5 4.5-3.5 8-2"/></svg></span>;
 }
 if(/microsoft|phi/.test(key)){
  return <span className="provider-logo microsoft" title="Microsoft"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/></svg></span>;
 }
 const letter=(publisher||name||'M').trim().charAt(0).toUpperCase();
 return <span className="provider-logo generic" title={publisher||name}>{letter}</span>;
}
