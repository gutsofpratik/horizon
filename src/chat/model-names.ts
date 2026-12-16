import {shortModel} from '../app/api';

export function modelDisplayName(name:string){
 const value=shortModel(name);
 const label=(value.split(/\s+·\s+/).at(-1)??value).split(/[\\/]/).at(-1)??value;
 return label.replace(/\.(?:gguf|ggml|safetensors|bin|pth|pt)$/i,'')
  .replace(/[-_. ](?:UD[-_. ]+)?(?:I?Q\d[A-Z0-9_]*|BF16|F16|F32|FP16|FP32|INT[48])(?:[-_. ]+(?:S|M|L|XL|XS|XXS|K|UD))*$/i,'')
  .replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim()||'Choose model';
}
