'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {pollWhileVisible} from './polling';

const RESOURCE_TIMEOUT_MS=30_000;
export class ApiError extends Error { constructor(message:string,public status:number){ super(message); this.name='ApiError'; } }
export async function api<T>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
  const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',signal,headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const json=await response.json().catch(()=>({error:'服务器暂时没有返回有效数据，请稍后重试。'}));
  if(!response.ok) throw new ApiError(json.error||'请求未完成，请稍后重试。',response.status);
  return json.data as T;
}
export function useResource<T>(path:string|null,poll=0){
  const [data,setData]=useState<T>();
  const [loading,setLoading]=useState(!!path);
  const [error,setError]=useState('');
  const activePath=useRef<string|null>(null);
  const request=useRef<{controller:AbortController;promise:Promise<void>}|undefined>(undefined);

  const load=useCallback((replace=false)=>{
    if(!path||activePath.current!==path)return Promise.resolve();
    if(request.current&&!replace)return request.current.promise;
    request.current?.controller.abort();

    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),RESOURCE_TIMEOUT_MS);
    const promise=api<T>(path,'GET',undefined,controller.signal).then(value=>{
      if(request.current?.controller!==controller)return;
      setData(value);
      setError('');
    }).catch(e=>{
      if(request.current?.controller!==controller)return;
      setError(controller.signal.aborted?'请求超时，请稍后重试。':e instanceof Error?e.message:'加载失败。');
    }).finally(()=>{
      clearTimeout(timeout);
      if(request.current?.controller!==controller)return;
      request.current=undefined;
      setLoading(false);
    });
    request.current={controller,promise};
    return promise;
  },[path]);

  useEffect(()=>{
    activePath.current=path;
    setData(undefined);
    setError('');
    setLoading(!!path);
    void load();
    return ()=>{
      activePath.current=null;
      request.current?.controller.abort();
      request.current=undefined;
    };
  },[load,path]);
  useEffect(()=>{
    if(path&&poll)return pollWhileVisible(poll,load);
  },[load,path,poll]);

  const reload=useCallback(()=>load(true),[load]);
  return {data,loading,error,reload};
}
export const errorMessage=(e:unknown)=>e instanceof Error?e.message:'操作未完成，请稍后重试。';
