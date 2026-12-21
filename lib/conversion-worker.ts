import {convertPixels} from './pattern';
self.onmessage = event => {
 const {pixels,settings,title}=event.data;
 try { self.postMessage({pattern:convertPixels(pixels,settings,title,stage=>self.postMessage({progress:stage}))}); }
 catch(error) { self.postMessage({error:error instanceof Error?error.message:'Conversion failed.'}); }
};
