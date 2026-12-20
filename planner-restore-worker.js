// Off-thread JSON parsing. Validation and atomic local replacement happen in the app.
self.onmessage=async e=>{
 try{const value=JSON.parse(await e.data.text());self.postMessage({ok:true,value});}
 catch{self.postMessage({ok:false,error:'Invalid JSON backup.'});}
};
