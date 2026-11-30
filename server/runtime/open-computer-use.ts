import {z} from 'zod';
import type {AppContext} from '../app.ts';
import {ToolError,type ToolRegistry} from '../tools/registry.ts';
export function registerOpenComputerUse(registry:ToolRegistry,app:AppContext){
 const available=()=>app.runtime?.ready?null:app.runtime?.error??'Open Computer Use requires the managed Horizon worker';
 const add=(name:string,description:string,input:z.ZodType)=>registry.register({
  name,description,input,capability:'computer',requires:'Open Computer Use in the managed Linux worker',available,
  handler:(args,ctx)=>{
   if(ctx.executionEnvironmentId)throw new ToolError('OCU_ENVIRONMENT','Open Computer Use is available in the managed local Horizon worker.');
   return app.runtime!.request(name,args,ctx);
  },
 });
 const appTarget={app:z.string().min(1).max(300)};
 const index=z.string().regex(/^\d+$/).max(12);
 const element={...appTarget,element_index:index};
 const coordinate=z.number().min(0).max(4096);
 add('computer_ocu_list_apps','Open Computer Use lists the currently running apps on this sandbox desktop.',z.object({}).strict());
 add('computer_ocu_get_app_state','Inspect a running sandbox app with Open Computer Use. Observe its window and accessibility tree before acting on it.',z.object({...appTarget,include_ax:z.boolean().optional(),include_screenshot:z.boolean().optional(),max_tree_nodes:z.number().int().min(1).max(1200).optional(),max_tree_depth:z.number().int().min(1).max(64).optional()}).strict());
 add('computer_ocu_click','Click an element index or window-relative screenshot coordinates from the latest Open Computer Use observation.',z.union([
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
