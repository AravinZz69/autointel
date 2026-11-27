import { scope,canAdmin,audit } from 'lib/audit.js';
import { getOpenRouterKey,getOpenRouterModel,OPENROUTER_BASE } from 'lib/openrouter.js';
import { setSetting } from 'lib/settings.js';

export const access='user';
export const methods=['GET','PUT','POST'];

const modelPattern=/^[a-z0-9][a-z0-9._-]{0,80}\/[a-z0-9][a-z0-9._:/-]{0,140}$/i;

export default async function(req,res){
 const sc=await scope(req);
 if(req.method==='GET'){
  const key=await getOpenRouterKey();
  return res.json({
   provider:'OpenRouter',
   configured:!!key,
   model:await getOpenRouterModel(),
   can_manage:canAdmin(sc),
   key_storage:'Hatchable project secret',
   key_name:'OPENROUTER_API_KEY'
  });
 }
 if(!canAdmin(sc))return res.status(403).json({error:'Only workspace admins can change project AI settings.'});
 if(req.method==='PUT'){
  const model=String(req.body&&req.body.model||'').trim();
  if(!modelPattern.test(model))return res.status(400).json({error:'Enter a valid OpenRouter model ID, for example openai/gpt-4o-mini.'});
  await setSetting('openrouter_model',model);
  await audit(req,'ai.openrouter.model.update','settings',null,{model});
  return res.json({saved:true,model,provider:'OpenRouter'});
 }
 const action=String(req.body&&req.body.action||'');
 if(action!=='test')return res.status(400).json({error:'Unsupported OpenRouter action.'});
 const key=await getOpenRouterKey();
 if(!key)return res.status(412).json({connected:false,error:'OpenRouter API key is not configured. Add OPENROUTER_API_KEY in the project Setup screen.'});
 const started=Date.now();
 try{
  const response=await fetch(OPENROUTER_BASE+'/models',{
   method:'GET',
   headers:{Authorization:'Bearer '+key,Accept:'application/json'},
   signal:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(10000):undefined
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   const status=response.status;
   await audit(req,'ai.openrouter.connection.failed','provider',null,{status});
   if(status===401)return res.status(412).json({connected:false,error:'OpenRouter rejected this API key. Check the secret in Hatchable Setup.'});
   if(status===429)return res.status(429).json({connected:false,error:'OpenRouter rate limit reached. Try the connection test again shortly.'});
   return res.status(502).json({connected:false,error:'OpenRouter could not validate the connection (HTTP '+status+').'});
  }
  const models=Array.isArray(data.data)?data.data:[];
  const model=await getOpenRouterModel();
  const selected= models.find(x=>x&&x.id===model);
  await audit(req,'ai.openrouter.connection.success','provider',null,{models_available:models.length,selected_model_available:!!selected,latency_ms:Date.now()-started});
  return res.json({
   connected:true,
   provider:'OpenRouter',
   models_available:models.length,
   selected_model:model,
   selected_model_available:!!selected,
   latency_ms:Date.now()-started
  });
 }catch(error){
  await audit(req,'ai.openrouter.connection.failed','provider',null,{reason:String(error&&error.message||error).slice(0,120)});
  return res.status(502).json({connected:false,error:'Could not reach OpenRouter. Check the network and try again.'});
 }
}