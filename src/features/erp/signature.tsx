import { useEffect, useRef } from 'react';
import SignaturePad from 'signature_pad';
import { Button } from '@/components/ui/button';
import { Eraser, Check } from 'lucide-react';
export function SignatureCanvas({onSave,saveLabel='اعتماد التوقيع',label='مساحة التوقيع المباشر',tall=false,ink='--foreground'}:{onSave:(image:string)=>void;saveLabel?:string;label?:string;tall?:boolean;ink?:string}) {
 const canvas = useRef<HTMLCanvasElement>(null); const pad = useRef<SignaturePad | null>(null);
 useEffect(()=>{const element=canvas.current;if(!element)return;const ratio=Math.max(window.devicePixelRatio||1,1);element.width=element.clientWidth*ratio;element.height=element.clientHeight*ratio;element.getContext('2d')?.scale(ratio,ratio);pad.current=new SignaturePad(element,{penColor:getComputedStyle(document.documentElement).getPropertyValue(ink).trim()});return ()=>pad.current?.off();},[ink]);
 return <div><canvas ref={canvas} width={800} height={300} className={`signature-canvas ${tall?'is-tall':''}`} aria-label={label}/><div className="mt-4 flex justify-between"><Button type="button" variant="outline" onClick={()=>pad.current?.clear()}><Eraser/>مسح</Button><Button type="button" onClick={()=>{if(pad.current && !pad.current.isEmpty())onSave(pad.current.toDataURL());}}><Check/>{saveLabel}</Button></div></div>;
}
