// Loopback-only upstream double for the explicitly opted-in Android gateway test.
import {server} from '../serve.mjs';
import {mockUpstream} from './upstream.mjs';
const peer=await mockUpstream();
const app=server({DEEPSEEK_API_KEY:'test-only'},{endpoint:peer.endpoint});
app.listen(4196,'127.0.0.1',()=>console.log('Android QA fixture on loopback port 4196'));
process.stdin.resume();
process.stdin.on('data',()=>{app.closeAllConnections();app.close();peer.close();process.stdin.pause();});

