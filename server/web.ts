import {startHost} from './start.ts';
import {registerModelRuntime} from './models/runtime.ts';
import {registerManagedSearch} from './search/windows-searxng.ts';
import {registerWindowsObscura} from './search/windows-obscura.ts';
import {DEFAULT_WEB_PORT} from './runtime/edition.ts';

process.env.PORT??=String(DEFAULT_WEB_PORT);
// Shared model services do not grant a web session native desktop privileges.
await startHost(undefined,(app,context)=>{registerModelRuntime(app,context);registerManagedSearch(app,context);registerWindowsObscura(app,context);});
