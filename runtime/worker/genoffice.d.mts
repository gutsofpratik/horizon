type GenOfficeFile={path:string;mediaType:string};
interface GenOfficeTransport {
 workspace:string;
 temp:string;
 resolvePath:(path:string)=>Promise<string>;
 run:(work:string,input:string)=>Promise<string>;
}
export function office(operation:string,args:unknown,transport?:GenOfficeTransport):
 Promise<{files?:GenOfficeFile[];[key:string]:unknown}>;
