import {workbenchCases,initialModuleGroups} from './test-case-model'
import {defaultSettings} from './SettingsPage'
const local=location.hostname==='127.0.0.1' && location.port==='38473'
let previewRev=0
export async function rpc(name:string,data:any={}){
 if(!local) return name==='save'?++previewRev:previewRev
 const r=await fetch('/'+name,{method:'POST',headers:{'x-key':location.hash.slice(1)},body:JSON.stringify(data)})
 if(!r.ok)throw Error(await r.text())
 return r.json()
}
export const initial=local?await rpc('load'):{rev:0,cases:workbenchCases,bugs:[],groups:initialModuleGroups,settings:defaultSettings}
