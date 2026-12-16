const rasterMediaTypes=new Set(['image/png','image/jpeg','image/gif','image/webp','image/avif']);

export function inlineImageUrl(file:{mediaType?:string;url?:string}){
 if(!file.mediaType||!rasterMediaTypes.has(file.mediaType)||!file.url)return undefined;
 return /^\/api\/files\/[\w-]+$/.test(file.url)?file.url:undefined;
}
