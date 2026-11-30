let enabled=false, ctx=null, last=0;
export const sound={
  get enabled(){return enabled;},
  async toggle(){enabled=!enabled;if(enabled){ctx??=new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();this.play("hello");}return enabled;},
  play(kind="tap"){
    if(!enabled||!ctx||document.hidden)return;
    const t=ctx.currentTime;if(t-last<.09)return;last=t;
    const tones={tap:[640,880],scan:[580,870,1160],hello:[440,660,880],connect:[380,570,760,1140],active:[520,780],quiet:[650,430],whoosh:[180,420],stop:[420,250]}[kind]||[640];
    tones.forEach((frequency,i)=>{const osc=ctx.createOscillator(),gain=ctx.createGain(),at=t+i*.065;osc.type=kind==="whoosh"?"triangle":"sine";osc.frequency.setValueAtTime(frequency,at);osc.frequency.exponentialRampToValueAtTime(frequency*1.025,at+.12);gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(kind==="tap"?.022:.035,at+.014);gain.gain.exponentialRampToValueAtTime(.0001,at+.22);osc.connect(gain);gain.connect(ctx.destination);osc.start(at);osc.stop(at+.24);});
  }
};
