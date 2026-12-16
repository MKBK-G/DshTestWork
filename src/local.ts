export async function rpc(name:string,data:any={}){
 const r=await fetch('/'+name,{method:'POST',headers:{'x-key':location.hash.slice(1)},body:JSON.stringify(data)})
 if(!r.ok)throw Error(await r.text())
 return r.json()
}
export const initial=await rpc('load')
export const accountVault=await rpc('account-vault').catch(()=>({accounts:{},tag:null}))
