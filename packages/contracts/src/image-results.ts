export function requestsImageOutput(text:string){
 const request=text.replace(/\b(?:do not|don't|never|no need to)\s+(?:edit|resize|crop|rotate|convert|export|save|create|generate)[^.!?\n]*/gi,'');
 return /\b(?:resize|crop|rotate|recolor|upscale|retouch)\b|\b(?:edit|transform|convert|export|save|create|generate|return|send)\b[^.!?\n]{0,75}\b(?:image|photo|picture|png|jpe?g|webp|gif|bmp|tiff?)\b|\b(?:image|photo|picture)\b[^.!?\n]{0,50}\b(?:convert|resize|crop|rotate|retouch)\b/i.test(request);
}
