import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {access,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {fault,processEnv,root,run,scoped,wait} from './common.mjs';

const sessions = new Map();
let displayCount = 100;
const binary = '/usr/local/bin/open-computer-use';

function spawnDesktop(program, args, env) {
  const child = spawn(program, args, {env, stdio:'ignore'});
  child.on('error', () => {});
  return child;
}

async function waitForSocket(path, child) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) break;
    try { await access(path); return; } catch { await wait(50); }
  }
  throw fault('DISPLAY_UNAVAILABLE', 'The sandbox desktop did not become ready');
}

async function createDesktop() {
  const number = displayCount++;
  const display = ':' + number;
  const directory = await mkdtemp('/tmp/workspace-desktop-');
  const bus = join(directory, 'bus');
  const env = {
    ...processEnv(display),
    XAUTHORITY: join(directory, 'Xauthority'),
    XDG_RUNTIME_DIR: directory,
    DBUS_SESSION_BUS_ADDRESS: 'unix:path=' + bus,
    NO_AT_BRIDGE: '0',
    GTK_A11Y: 'always',
  };
  const state = {directory, display, env, children:[],screenId:null};
  try {
    await writeFile(env.XAUTHORITY, '', {mode:0o600});
    await run('xauth', ['-f', env.XAUTHORITY, 'add', display, 'MIT-MAGIC-COOKIE-1', randomBytes(16).toString('hex')]);
    const dbus = spawnDesktop('dbus-daemon', ['--session', '--nofork', '--nopidfile', '--address=' + env.DBUS_SESSION_BUS_ADDRESS], env);
    state.children.push(dbus);
    await waitForSocket(bus, dbus);
    const xvfb = spawnDesktop('Xvfb', [display, '-screen', '0', '1280x800x24', '-nolisten', 'tcp', '-auth', env.XAUTHORITY], env);
    state.children.push(xvfb);
    await waitForSocket('/tmp/.X11-unix/X' + number, xvfb);
    state.children.push(spawnDesktop('openbox', [], env));
    return state;
  } catch (error) {
    await stopDesktop(state);
    throw error;
  }
}

async function stopDesktop(state) {
  state.client?.close();
  for (const child of state.children.reverse()) child.kill();
  await rm(state.directory, {recursive:true,force:true});
}

export function desktopSession(session) {
  if (!sessions.has(session)) {
    sessions.set(session, createDesktop().catch(error => {sessions.delete(session);throw error;}));
  }
  return sessions.get(session);
}

export async function closeDesktop(session) {
  const desktop = sessions.get(session);
  sessions.delete(session);
  if (desktop) await stopDesktop(await desktop);
}

function startComputer(env) {
  const child = spawn(binary, ['horizon-stdio'], {env, detached:true, stdio:['pipe','pipe','ignore']});
  const lines = createInterface({input:child.stdout});
  let pending;
  let closed = false;
  const unavailable = () => fault('COMPUTER_UNAVAILABLE', 'Open Computer Use stopped. Inspect the app again before retrying.');
  const fail = () => {closed = true;pending?.reject(unavailable());};
  child.on('error', fail);
  child.on('exit', fail);
  child.stdin.on('error', fail);
  lines.on('close', fail);
  lines.on('line', line => {
    try { pending?.resolve(JSON.parse(line)); }
    catch { pending?.reject(fault('COMPUTER_FAILED', 'Invalid response from Open Computer Use')); }
  });
  const close = () => {
    if (!closed && child.pid) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    }
    lines.close();
    child.stdin.destroy();
  };
  return {
    get closed(){return closed;},
    close,
    async call(tool,args){
      if (closed) throw unavailable();
      let timeout;
      try {
        return await new Promise((resolve,reject) => {
          pending = {resolve,reject};
          timeout = setTimeout(() => {
            reject(fault('COMPUTER_TIMEOUT', 'Open Computer Use timed out. Inspect the app again before retrying.'));
            close();
          },45000);
          child.stdin.write(JSON.stringify({tool,args}) + '\n');
        });
      } finally {
        clearTimeout(timeout);
        pending = undefined;
      }
    },
  };
}

const toolNames = new Map([
  ['computer_list_apps','list_apps'], ['computer_get_app_state','get_app_state'],
  ['computer_click','click'], ['computer_secondary_action','perform_secondary_action'],
  ['computer_scroll','scroll'], ['computer_drag','drag'], ['computer_type','type_text'],
  ['computer_key','press_key'], ['computer_set_value','set_value'],
]);

export async function openComputerUse(operation,args,session) {
  const tool = toolNames.get(operation);
  if (!tool) throw fault('UNKNOWN_OPERATION', 'Unknown computer operation');
  const state = await desktopSession(session);
  if (!state.client || state.client.closed) state.client = startComputer(state.env);
  const result = await state.client.call(tool,args);
  const text = result.content.filter(item => item.type === 'text').map(item => item.text).join('\n').slice(0,16000);
  if (result.isError) throw fault('COMPUTER_FAILED', text || 'Open Computer Use could not perform the operation');
  const image = result.content.find(item => item.type === 'image' && item.mimeType === 'image/png')?.data;
  if (!image) return {text};
  const bytes = Buffer.from(image,'base64');
  if (bytes.length < 24 || !bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) {
    throw fault('INVALID_SCREENSHOT','Open Computer Use did not return a valid PNG');
  }
  const path = 'screenshots/' + randomUUID() + '.png';
  const directory = await scoped('screenshots');
  await mkdir(directory,{recursive:true});
  await writeFile(await scoped(path),bytes,{flag:'wx'});
  return {text,screenshot:{width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),path,image}};
}

export async function invalidateDesktop(session) {
  const desktop = await sessions.get(session);
  if (desktop) desktop.screenId=null;
  if (desktop?.client) {
    desktop.client.close();
    desktop.client = undefined;
  }
}

export async function captureDesktop(session){const state=await desktopSession(session);const directory=join(root,'screenshots');await mkdir(directory,{recursive:true});const id=randomUUID();const filename=join(directory,id+'.png');await run('scrot',[filename],{env:state.env,timeout:10000});state.screenId=id;return {screenshot:{screen_id:id,width:1280,height:800,path:'screenshots/'+id+'.png',image:(await readFile(filename)).toString('base64')}};}
export async function computer(operation,args,session){
 const state=await desktopSession(session);
 state.client?.close();state.client=undefined;
 if(operation==='computer_wait'){await wait(Math.min(args.duration_ms??1000,5000));return captureDesktop(session);}
 if(operation==='computer_screenshot')return captureDesktop(session);
 if(operation==='computer_appshot'){let text='';try{const active=(await run('xdotool',['getactivewindow'],{env:state.env,timeout:3000})).trim();text=(await run('xdotool',['getwindowname',active],{env:state.env,timeout:3000})).trim();}catch{}return {...await captureDesktop(session),application:{text,note:'Window title is available. Read custom-rendered application content from the actual screenshot.'}};}
 if(operation==='computer_windows'){const text=await run('wmctrl',['-lp'],{env:state.env,timeout:10000});state.windows=new Map();const windows=text.split('\n').filter(Boolean).slice(0,200).map(line=>{const [handle,,pid,,...title]=line.trim().split(/\s+/),window_id=randomUUID();state.windows.set(window_id,{handle,pid:Number(pid),time:Date.now()});return {window_id,process_id:Number(pid),title:title.join(' ')};});return {windows};}
 if(operation==='computer_open_application'){if(typeof args.application!=='string'||!args.application||args.application.includes('\0')||(!args.application.startsWith('/')&&!/^[A-Za-z0-9._-]+$/.test(args.application)))throw fault('INVALID_ARGUMENTS','Use an executable name or absolute path, not a shell command');if(!Array.isArray(args.arguments)||args.arguments.length>30||args.arguments.some(value=>typeof value!=='string'||value.length>4000||value.includes('\0')))throw fault('INVALID_ARGUMENTS','Application arguments must be at most 30 regular strings');const child=spawn(args.application,args.arguments,{cwd:root,env:state.env,stdio:'ignore'});await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});await wait(250);return {...await captureDesktop(session),process_id:child.pid};}
 if(operation==='computer_focus_window'){const reference=state.windows?.get(args.window_id);if(!reference)throw fault('WINDOW_NOT_OBSERVED','List windows before selecting an observed ID');if(Date.now()-reference.time>60000)throw fault('STALE_WINDOW','Window observation expired; list windows again');const pid=Number((await run('xdotool',['getwindowpid',reference.handle],{env:state.env,timeout:10000})).trim());if(pid!==reference.pid)throw fault('STALE_WINDOW','Window changed; list windows again');await run('wmctrl',['-ia',reference.handle],{env:state.env,timeout:10000});return captureDesktop(session);}
 if(args.screen_id!==state.screenId)throw fault('STALE_SCREENSHOT','Capture the desktop again before using coordinates');
 state.screenId=null;
 await run('python3',['/opt/worker/desktop-input.py'],{env:state.env,input:JSON.stringify({operation,args}),timeout:10000});
 return captureDesktop(session);
}
