import {z} from 'zod';
import type {AppContext} from '../app.ts';
import {ToolError,type ToolRegistry} from '../tools/registry.ts';
import {nativeAvailable} from './native.ts';
import {windowsComputerUse} from './windows-computer-use.ts';

const windowsToolNames:Record<string,string>={
 computer_ocu_list_apps:'list_apps',computer_ocu_get_app_state:'get_app_state',
 computer_ocu_click:'click',computer_ocu_secondary_action:'perform_secondary_action',
 computer_ocu_scroll:'scroll',computer_ocu_drag:'drag',computer_ocu_type:'type_text',
 computer_ocu_key:'press_key',computer_ocu_set_value:'set_value',
};

export function registerOpenComputerUse(registry:ToolRegistry,app:AppContext){
 const windows=app.runtime?.localWorkerEnabled===false;
 const available=()=>windows?(nativeAvailable(app,'computer_windows')?null:'Connect the Windows desktop session to use Open Computer Use'):app.runtime?.ready?null:app.runtime?.error??'Open Computer Use requires the managed Horizon worker';
 const add=(name:string,description:string,input:z.ZodType)=>registry.register({
  name,description,input,capability:'computer',requires:windows?'Native Windows desktop and Open Computer Use helper':'Open Computer Use in the managed Linux worker',available,
  handler:(args,ctx)=>{
   if(!ctx.vision&&name==='computer_ocu_click'&&typeof args.element_index!=='string'){
    throw new ToolError('VISION_REQUIRED','Screenshot-coordinate clicks require a model with vision. Use an observed accessibility element index.');
   }
   if(!ctx.vision&&name==='computer_ocu_get_app_state')args={...args,include_ax:true,include_screenshot:false};
   if(windows){
    if(ctx.edition!=='desktop'||ctx.remoteGrantId||ctx.executionEnvironmentId||!nativeAvailable(app,'computer_windows')){
     throw new ToolError('NATIVE_DESKTOP_REQUIRED','Use Open Computer Use from the local Horizon Windows desktop session.');
    }
    return windowsComputerUse(windowsToolNames[name],args,ctx);
   }
   if(ctx.executionEnvironmentId)throw new ToolError('OCU_ENVIRONMENT','Open Computer Use is available in the managed local Horizon worker.');
   return app.runtime!.request(name,args,ctx);
  },
 });
 const appTarget={app:z.string().min(1).max(300)};
 const index=z.string().regex(/^\d+$/).max(12);
 const element={...appTarget,element_index:index};
 const coordinate=z.number().min(0).max(4096);
 add('computer_ocu_list_apps','List the running apps on the connected desktop with Open Computer Use.',z.object({}).strict());
 add('computer_ocu_get_app_state','Inspect a running app with Open Computer Use. Observe its accessibility tree before acting. Screenshots require a model with vision.',z.object({...appTarget,include_ax:z.boolean().optional(),include_screenshot:z.boolean().optional(),max_tree_nodes:z.number().int().min(1).max(1200).optional(),max_tree_depth:z.number().int().min(1).max(64).optional()}).strict());
 add('computer_ocu_click','Click an element index from the latest accessibility observation. Window-relative screenshot coordinates require a model with vision.',z.union([
  z.object({...element,click_count:z.number().int().min(1).max(2).optional(),mouse_button:z.enum(['left','right','middle']).optional()}).strict(),
  z.object({...appTarget,x:coordinate,y:coordinate,click_count:z.number().int().min(1).max(2).optional(),mouse_button:z.enum(['left','right','middle']).optional()}).strict(),
 ]));
 add('computer_ocu_secondary_action','Invoke an accessibility action listed for an observed element.',z.object({...element,action:z.string().min(1).max(200)}).strict());
 add('computer_ocu_scroll','Scroll an observed accessibility element.',z.object({...element,direction:z.enum(['up','down','left','right']),pages:z.number().positive().max(10).optional()}).strict());
 add('computer_ocu_drag','Drag between coordinates relative to the observed app window.',z.object({...appTarget,from_x:coordinate,from_y:coordinate,to_x:coordinate,to_y:coordinate}).strict());
 add('computer_ocu_type','Enter text in the observed app using Open Computer Use.',z.object({...appTarget,text:z.string().min(1).max(12000)}).strict());
 add('computer_ocu_key','Send a key or chord such as Return or Ctrl+a to the observed app.',z.object({...appTarget,key:z.string().min(1).max(80)}).strict());
 add('computer_ocu_set_value','Set the value of an observed editable accessibility element.',z.object({...element,value:z.string().max(12000)}).strict());
}
