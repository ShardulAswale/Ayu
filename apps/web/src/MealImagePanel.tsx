import React from 'react';
import { Camera, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { CatalogFood, FoodCatalogPage, FoodEntry, Recipe, mealImageRequest, workspaceApi } from './workspace-client';

type CatalogueMatch = { recordType:'food'|'recipe'; recordId:string; name:string; matchScore:number };
type RecognitionItem = {
  observationId:string; name:string; alternatives:string[]; uncertainty:'low'|'medium'|'high';
  location?:string|null; visibleCountHint?:number|null; catalogueMatches:CatalogueMatch[];
};
type PortionReview = { matchKey:string; amount:string };
type NutritionResult = {
  items:Array<{recordId:string;name:string;amount:number;unit:string;nutrients:Record<string,number>;complete:Record<string,boolean>}>;
  totals:Record<string,number>;complete:Record<string,boolean>;missing:Record<string,number>;
};
async function sanitiseLocally(file: File): Promise<Blob> {
  if (file.size > 5*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) {
    throw new Error('Use a JPEG, PNG or WebP image smaller than 5 MB.');
  }
  const picture = await createImageBitmap(file);
  try {
    if (picture.width*picture.height > 20_000_000) throw new Error('Image dimensions exceed the allowed limit.');
    const scale = Math.min(1,1024/Math.max(picture.width,picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(picture.width*scale));
    canvas.height = Math.max(1,Math.round(picture.height*scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser cannot process images');
    context.drawImage(picture,0,0,canvas.width,canvas.height);
    // Re-encoding removes metadata including source EXIF/GPS before it leaves the device.
    const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
      output=>output?resolve(output):reject(new Error('Unable to convert image')), 'image/webp',.8));
    if (blob.type !== 'image/webp') throw new Error('This browser cannot encode safe WebP images.');
    return blob;
  } finally { picture.close(); }
}
export function MealImagePanel({ entry, writable, onUpdated }: {
  entry: FoodEntry; writable: boolean; onUpdated:()=>void;
}) {
  const [preview,setPreview] = React.useState('');
  const [busy,setBusy] = React.useState(false);
  const [error,setError] = React.useState('');
  const [suggestions,setSuggestions] = React.useState<RecognitionItem[]>([]);
  const [portions,setPortions] = React.useState<Record<string,PortionReview>>({});
  const [nutrition,setNutrition] = React.useState<NutritionResult|null>(null);
  const [jobStatus,setJobStatus] = React.useState('');
  const hasImage=Boolean(entry.imageId || entry.imageStorage);
  React.useEffect(()=>{
    let active=true;let url='';
    setPreview('');setSuggestions([]);setPortions({});setNutrition(null);setError('');
    if (hasImage) void mealImageRequest(entry.id,'GET')
      .then(async r=>r.blob()).then(blob=>{
        if(!active)return;
        url=URL.createObjectURL(blob);setPreview(url);
      }).catch(e=>{if(active)setError(e instanceof Error?e.message:'Image unavailable');});
    return ()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[entry.id,entry.imageId,entry.imageStorage,hasImage]);
  const upload = async (file?:File) => {
    if (!file || busy) return;
    setBusy(true);setError('');
    try {
      const clean = await sanitiseLocally(file);
      await mealImageRequest(entry.id,'POST',clean);
      onUpdated();
    } catch(cause) { setError(cause instanceof Error?cause.message:'Upload failed'); }
    finally{setBusy(false);}
  };
  const remove = async () => {
    if(!window.confirm('Remove this private meal photo?'))return;
    setBusy(true);setError('');
    try{await mealImageRequest(entry.id,'DELETE');onUpdated();}
    catch(cause){setError(cause instanceof Error?cause.message:'Remove failed');}
    finally{setBusy(false);}
  };
  const recognise = async () => {
    setBusy(true);setError('');setSuggestions([]);setPortions({});setNutrition(null);setJobStatus('Queueing local recognition…');
    try{
      const created=await workspaceApi<{ jobId:string;status:string }>('entries/'+entry.id+'/recognition-jobs','POST');
      for(let attempt=0;attempt<45;attempt++){
        const job=await workspaceApi<{status:string;result?:{items:RecognitionItem[]};errorCode?:string}>('ai-jobs/'+created.jobId);
        setJobStatus(job.status==='claimed'?'Analysing on the private vision worker…':'Waiting for the private vision worker…');
        if(job.status==='succeeded'){
          const items=job.result?.items || [];
          setSuggestions(items);
          setPortions(Object.fromEntries(items.map(item=>[item.observationId,{matchKey:'',amount:item.visibleCountHint ? String(item.visibleCountHint) : '1'}])));
          setJobStatus('');return;
        }
        if(job.status==='failed'||job.status==='expired')throw new Error('Local recognition is unavailable. Please enter the foods manually.');
        await new Promise(resolve=>window.setTimeout(resolve,2000));
      }
      setJobStatus('Recognition is still queued. You can continue with manual entry and try again later.');
    }catch(cause){setError(cause instanceof Error?cause.message:'Local recognition unavailable');}
    finally{setBusy(false);}
  };
  const addMissed = () => {
    const observationId=crypto.randomUUID();
    setSuggestions(items=>[...items,{observationId,name:'',alternatives:[],uncertainty:'high',location:null,visibleCountHint:null,catalogueMatches:[]}]);
    setPortions(value=>({...value,[observationId]:{matchKey:'',amount:'1'}}));
    setNutrition(null);
  };
  const removeSuggestion = (observationId:string) => {
    setSuggestions(items=>items.filter(item=>item.observationId!==observationId));
    setPortions(value=>{const next={...value};delete next[observationId];return next;});
    setNutrition(null);
  };
  const calculate = async () => {
    const components=suggestions.flatMap(item=>{
      const review=portions[item.observationId];
      const match=item.catalogueMatches.find(candidate=>`${candidate.recordType}:${candidate.recordId}`===review?.matchKey);
      const amount=Number(review?.amount);
      return match && Number.isFinite(amount) && amount>0 ? [{
        recordType:match.recordType,recordId:match.recordId,amount,
        unit:match.recordType==='food'?'grams':'servings',
      }] : [];
    });
    if(!components.length){setError('Select at least one catalogue record and enter a valid portion.');return;}
    setBusy(true);setError('');
    try{setNutrition(await workspaceApi<NutritionResult>('recognition/nutrition','POST',{components}));}
    catch(cause){setError(cause instanceof Error?cause.message:'Unable to calculate nutrition');}
    finally{setBusy(false);}
  };
  const searchCatalogue = async (item:RecognitionItem) => {
    const query=item.name.trim();
    if(!query){setError('Enter a food name before searching the catalogue.');return;}
    setBusy(true);setError('');
    try{
      const [foods,recipes]=await Promise.all([
        workspaceApi<FoodCatalogPage>(`foods?q=${encodeURIComponent(query)}&limit=10`),
        workspaceApi<Recipe[]>('recipes'),
      ]);
      const lowered=query.toLocaleLowerCase();
      const recipeMatches=recipes.filter(recipe=>recipe.name.toLocaleLowerCase().includes(lowered)).slice(0,10);
      const matches:CatalogueMatch[]=[
        ...foods.items.map((food:CatalogFood)=>({recordType:'food' as const,recordId:food.id,name:food.name,matchScore:1})),
        ...recipeMatches.map(recipe=>({recordType:'recipe' as const,recordId:recipe.id,name:recipe.name,matchScore:1})),
      ].slice(0,10);
      setSuggestions(items=>items.map(value=>value.observationId===item.observationId?{...value,catalogueMatches:matches}:value));
      setNutrition(null);
      if(!matches.length)setError('No catalogue records matched that name. Keep it unmatched or try another name.');
    }catch(cause){setError(cause instanceof Error?cause.message:'Catalogue search failed');}
    finally{setBusy(false);}
  };
  const apply = async (candidate:RecognitionItem) => {
    if(entry.recipeId){setError('Remove the linked recipe using Edit before changing the food name.');return;}
    setBusy(true);setError('');
    try{
      await workspaceApi('entries/'+entry.id,'PATCH',{
        foodName:candidate.name,eatenAt:entry.eatenAt,quantity:entry.quantity,unit:entry.unit,
        notes:entry.notes || '',
      });
      setSuggestions([]);onUpdated();
    }catch(cause){setError(cause instanceof Error?cause.message:'Unable to apply suggestion');}
    finally{setBusy(false);}
  };
  const confirmedCount=suggestions.filter(item=>Boolean(portions[item.observationId]?.matchKey)).length;
  const nutritionComplete=Boolean(nutrition) && confirmedCount===suggestions.length && Object.values(nutrition!.complete).every(Boolean);
  return <details className="ws-meal-photo">
    <summary><Camera size={15}/> Meal photograph {hasImage?'· attached':'· optional'}</summary>
    <p>Images are processed privately. Automated recognition requires a configured local model and must be confirmed manually. Nutrition is not inferred from a photograph.</p>
    {error && <p role="alert" className="ws-meal-photo-error">{error}</p>}
    {jobStatus && <p role="status">{jobStatus}</p>}
    {hasImage && preview && <img alt={'Food diary photo for '+entry.foodName} src={preview} className="ws-meal-thumb"/>}
    {hasImage && !preview && !error && <span role="status">Loading private image…</span>}
    {writable && <div className="ws-inline-actions">
      <label className="ws-secondary ws-meal-upload"><ImagePlus size={14}/>{busy?'Processing…':hasImage?'Replace photograph':'Attach photograph'}
        <input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.currentTarget.value='';}}/>
      </label>
      {hasImage && <button type="button" className="ws-secondary" disabled={busy} onClick={()=>void recognise()}><RefreshCw size={14}/> Analyse meal</button>}
      {hasImage && <button type="button" className="ws-secondary" disabled={busy} onClick={addMissed}>Add food manually</button>}
      {hasImage && <button type="button" className="ws-secondary" disabled={busy} onClick={()=>void remove()}><Trash2 size={14}/> Remove</button>}
    </div>}
    {!!suggestions.length && <div className="ws-meal-suggestions"><strong>Review detected foods</strong>
      {suggestions.map((suggestion,i)=><div key={suggestion.observationId}>
        <input aria-label={'Detected food '+(i+1)} value={suggestion.name}
          onChange={event=>{setSuggestions(items=>items.map(item=>item.observationId===suggestion.observationId?{...item,name:event.target.value}:item));setNutrition(null);}}/>
        <span>{suggestion.uncertainty} uncertainty{suggestion.location?' · '+suggestion.location:''}</span>
        {!!suggestion.alternatives.length && <small>Alternatives: {suggestion.alternatives.join(', ')}</small>}
        <label>Catalogue record
          <select value={portions[suggestion.observationId]?.matchKey || ''}
            onChange={event=>{setPortions(value=>({...value,[suggestion.observationId]:{...(value[suggestion.observationId] || {amount:'1'}),matchKey:event.target.value}}));setNutrition(null);}}>
            <option value="">Unmatched — no nutrition</option>
            {suggestion.catalogueMatches.map(match=><option key={`${match.recordType}:${match.recordId}`} value={`${match.recordType}:${match.recordId}`}>
              {match.name} ({match.recordType}, {Math.round(match.matchScore*100)}%)
            </option>)}
          </select>
        </label>
        <button type="button" className="ws-secondary" disabled={busy||!suggestion.name.trim()} onClick={()=>void searchCatalogue(suggestion)}>Search catalogue</button>
        {!!portions[suggestion.observationId]?.matchKey && <label>
          {suggestion.catalogueMatches.find(match=>`${match.recordType}:${match.recordId}`===portions[suggestion.observationId]?.matchKey)?.recordType==='food'?'Grams':'Servings'}
          <input type="number" min="0.01" step="0.01" value={portions[suggestion.observationId]?.amount || ''}
            onChange={event=>{setPortions(value=>({...value,[suggestion.observationId]:{...(value[suggestion.observationId] || {matchKey:''}),amount:event.target.value}}));setNutrition(null);}}/>
        </label>}
        <button type="button" disabled={busy||!suggestion.name.trim()} onClick={()=>void apply(suggestion)}>Use name for this diary entry</button>
        <button type="button" onClick={()=>removeSuggestion(suggestion.observationId)}>Remove suggestion</button>
      </div>)}
      <div className="ws-inline-actions">
        <button type="button" className="ws-secondary" onClick={addMissed}>Add missed item</button>
        <button type="button" disabled={busy} onClick={()=>void calculate()}>Calculate known nutrition</button>
      </div>
      {nutrition && <div role="status">
        <strong>{nutritionComplete?'Meal totals':'Known subtotal'}</strong>
        {nutrition.items.map(item=><small key={`${item.recordId}:${item.amount}`}>{item.name}: {item.nutrients.calories?.toFixed(1) ?? 'unknown'} kcal</small>)}
        <p>{nutrition.totals.calories?.toFixed(1) ?? '—'} kcal · {nutrition.totals.protein?.toFixed(1) ?? '—'} g protein · {nutrition.totals.carbohydrate?.toFixed(1) ?? '—'} g carbohydrate · {nutrition.totals.fat?.toFixed(1) ?? '—'} g fat · {nutrition.totals.fibre?.toFixed(1) ?? '—'} g fibre</p>
        {!nutritionComplete && <small>Unknown or unmatched items are excluded, never counted as zero.</small>}
      </div>}
      <small>Each food remains separate. Catalogue selection and portion confirmation are required; the model never supplies nutrition.</small>
    </div>}
  </details>;
}
