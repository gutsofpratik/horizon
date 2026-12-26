export function requestsPastChats(text:string){
 return /\bchat_history_(?:search|read)\b|\b(?:(?:past|previous|earlier|recent|last|old|other|another|saved)\s+(?:(?:horizon|claude|chatgpt)\s+)?(?:chats?|conversations?)|(?:chat|conversation)\s+history)\b|\b(?:what|when|where)\b[^.!?\n]{0,45}\b(?:did we|have we)\s+(?:discuss|talk|say)\b/i.test(text);
}

/** A named saved file is an outcome even when research is the main task. */
export function explicitFileTask(text:string){
 const pattern=/\b(?:save|write|export|create|generate|update|edit|revise|overwrite)\b\s+(?:(?:a|an|the|short|brief|new|revised|updated|small|local|file|report|it|as|to|into|called|named)\s+){0,8}["'`]?[-\w]+\.(?:md|txt|json|csv|html|svg|xlsx|docx|pptx|pdf)\b/gi;
 for(const match of text.matchAll(pattern))if(!/\b(?:do not|don't|never|no need to)\s*$/i.test(text.slice(Math.max(0,match.index!-24),match.index)))return true;
 return false;
}
