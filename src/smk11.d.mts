export function inspect(entry:unknown,doc:unknown):{problems:string[],liveBlockers:string[]}
export function simulate(entry:unknown,doc:unknown,fault?:string):{status:string,checks:string[],events:unknown[],error?:string}
export function report(record:unknown):string
