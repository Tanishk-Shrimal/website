/* Small, browser-only illustrations. No external model or service is used. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = sel => Array.from(document.querySelectorAll(sel));
  const flow = (id, items) => {
    const host = $(id); host.replaceChildren();
    items.forEach((item, i) => {
      if (i) { const a = document.createElement('span'); a.className = 'arrow'; a.textContent = '↓'; a.setAttribute('aria-hidden','true'); host.append(a); }
      const b = document.createElement('span'); b.textContent = item; host.append(b);
    });
  };
  const pressed = (selector, key, value) => all(selector).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === value)));
  const bind = (selector, key, callback) => all(selector).forEach(b => b.addEventListener('click', () => callback(b.dataset[key])));
  let step = 0;
  function showStep(n, moveFocus = false) {
    step = Math.max(0, Math.min(4, n));
    all('[data-panel]').forEach(p => p.hidden = +p.dataset.panel !== step);
    all('[data-step]').forEach(b => +b.dataset.step === step ? b.setAttribute('aria-current','step') : b.removeAttribute('aria-current'));
    $('previous').disabled = step === 0;
    $('next').textContent = step === 4 ? 'Back to the beginning ↺' : 'Next →';
    $('progress').textContent = (step + 1) + ' of 5';
    redraw();
    if (moveFocus) {
      const selected = document.querySelector('[data-step="' + step + '"]');
      selected.focus(); selected.scrollIntoView({block:'nearest', behavior:'instant'});
    }
  }
  bind('[data-step]', 'step', i => showStep(+i));
  $('previous').onclick = () => showStep(step - 1, true);
  $('next').onclick = () => showStep(step === 4 ? 0 : step + 1, true);

  const concepts = {
    ai: ['Artificial intelligence','Systems that solve tasks involving reasoning, planning, perception or learning.',['Problem','Intelligent algorithm','Decision or solution'],'AI includes methods that never train on data.'],
    rules: ['Rules & logic','Hand-written knowledge and logical inference can solve tasks without learning.',['Facts + rules','Apply logic','Conclusion'],'Example: a rule-based expert system.'],
    search: ['Search & planning','Explore possible actions to find a good sequence or decision.',['Current state','Search possible moves','Choose a path'],'Example: chess search; no trained model is strictly required.'],
    ml: ['Machine learning','Adjust model parameters using data, experience or an objective.',['Data or objective','Training','Learned function'],'A learned model can be simple: even fitting a straight line has this structure.'],
    classical: ['Classical machine learning','Methods such as regression, decision trees and support vector machines.',['Examples','Fit parameters or rules','Predictions'],'Neural networks are not required.'],
    shallow: ['Shallow neural networks','A network with only a small number of trainable layers.',['Input','Small network','Output'],'Depth is a property of the model, not the learning signal.'],
    dl: ['Deep learning','Train neural networks built from multiple layers of transformations.',['Input','Features at successive layers','Output'],'CNNs, transformers and graph networks are examples of architectures often used in deep learning.'],
    cnn: ['Convolutional network (CNN)','Uses shared local filters to process spatially structured data.',['Grid of values','Repeated local filter','Feature map'],'Useful for images and lattice fields.'],
    transformer: ['Transformer','Uses attention to combine information across tokens or sites.',['Input tokens','Attention + transformations','Contextual features'],'Useful for sequences and long-range interactions.'],
    gnn: ['Graph neural network (GNN)','Exchanges information between connected nodes.',['Graph','Message passing','Updated node features'],'Useful for molecules and other relational data.']
  };
  function concept(key) {
    const [title,desc,nodes,note] = concepts[key];
    pressed('[data-concept]','concept',key);
    $('concept-title').textContent = title; $('concept-text').textContent = desc; $('concept-note').textContent = note;
    flow('concept-flow', nodes);
  }
  bind('[data-concept]','concept',concept); concept('ai');

  const palette = () => {
    const css = getComputedStyle(document.documentElement);
    return Object.fromEntries(['text','text-muted','border','bg-elev','bg-soft','accent','series-1','series-2','series-3','series-7'].map(k => [k,css.getPropertyValue('--'+k).trim()]));
  };
  function painter(canvas) {
    const c=canvas.getContext('2d'), p=palette(); c.clearRect(0,0,canvas.width,canvas.height);
    const line=(x,y,X,Y,color=p.border,w=2,alpha=1)=>{c.save();c.globalAlpha=alpha;c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();c.restore()};
    const dot=(x,y,r=5,color=p.accent,alpha=1)=>{c.save();c.globalAlpha=alpha;c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();c.restore()};
    const txt=(s,x,y,color=p.text,size=17,align='center')=>{c.fillStyle=color;c.font=size+'px system-ui,sans-serif';c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y)};
    const rect=(x,y,w,h,color=p['bg-soft'],border=p.border)=>{c.fillStyle=color;c.fillRect(x,y,w,h);c.strokeStyle=border;c.lineWidth=1.5;c.strokeRect(x,y,w,h)};
    const arrow=(x,y,X,Y,color=p['text-muted'],w=2)=>{line(x,y,X,Y,color,w);const a=Math.atan2(Y-y,X-x);line(X,Y,X-10*Math.cos(a-.5),Y-10*Math.sin(a-.5),color,w);line(X,Y,X-10*Math.cos(a+.5),Y-10*Math.sin(a+.5),color,w)};
    const path=(pts,color=p.accent,w=3)=>{c.strokeStyle=color;c.lineWidth=w;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke()};
    return {c,p,line,dot,txt,rect,arrow,path};
  }
  function seeded(n=17) { return () => { n=(1664525*n+1013904223)>>>0; return (n+.5)/4294967296; }; }
  function normals(n,seed) {
    const random=seeded(seed);
    return Array.from({length:n},()=>{const r=Math.sqrt(-2*Math.log(random())),t=2*Math.PI*random();return [r*Math.cos(t),r*Math.sin(t)]});
  }
  const cloud=normals(220,21), extra=normals(220,481);
  const labelled=Array.from({length:15},(_,i)=>[i/14, .15+.7*i/14+.075*Math.sin(i*3.7)]);
  const clusterPoints=normals(84,529).map(([x,y],i)=>[.5+.11*x+(i%2?-.23:.23),.5+.11*y+(i%2?.14:-.14)]);
  function canvasIn(id, label) {
    $(id).innerHTML='<canvas class="ai-canvas" id="learning-canvas" width="680" height="360" role="img"></canvas>';
    $('learning-canvas').setAttribute('aria-label',label);
  }
  let learning='supervised', slope=.35, clustered=false, revealed=false, trials=[0,0], wins=[0,0], lastReward='';
  const learningInfo={
    supervised:['Fit labelled examples','Predict a known output from an input.',['Input and correct output','Compare prediction with label','Update model'],'Move the slope until the prediction follows the examples. The mean squared error is computed over the displayed points.'],
    unsupervised:['Find structure without labels','Discover groups or structure in observations.',['Unlabelled points','Find structure','Group assignments'],'This toy assigns points to the nearest of two fixed centres; it illustrates clustering, not a trained clustering algorithm.'],
    self:['Create a target from the input','Hide part of the input, then predict the missing part.',['Original sentence','Hide a word','Predict the hidden word'],'The original word supplies the answer without an external label. This is an illustration, not a language model.'],
    rl:['Learn from rewards','Choose actions and observe their rewards.',['Choose an action','Receive a reward','Improve a strategy'],'Try each arm several times. The reward probabilities are 30% and 70%; the estimates are actual sample averages. No policy optimizer is running.'],
    action:['Learn from a physical objective','Use a known action or energy to judge generated samples.',['Easy-to-sample prior','Parameterized sampler','Action-based loss'],'An action-based variational objective can train a sampler without existing target configurations.']
  };
  function setLearning(key) {
    learning=key; pressed('[data-learning]','learning',key);
    const [title,desc,nodes,note]=learningInfo[key];
    $('learning-title').textContent=title; $('learning-text').textContent=desc; flow('learning-flow',nodes); $('learning-note').textContent=note;
    const controls=$('learning-controls'), viz=$('learning-viz');
    controls.replaceChildren(); viz.replaceChildren();
    if(key==='supervised'){
      canvasIn('learning-viz','Scatter plot of labelled data with adjustable regression line');
      controls.innerHTML='<label for="slope">Slope = <output id="slope-value"></output></label><input id="slope" type="range" min="0" max="1.2" step=".01"><p class="small">Mean squared error: <strong id="mse"></strong></p>';
      $('slope').value=slope; $('slope').oninput=e=>{slope=+e.target.value;drawLearning()};
    } else if(key==='unsupervised'){
      canvasIn('learning-viz','Unlabelled points and optional nearest-centre cluster assignments');
      controls.innerHTML='<div class="ai-mini-actions"><button type="button" id="cluster-toggle"></button></div>';
      $('cluster-toggle').onclick=()=>{clustered=!clustered;drawLearning()};
    } else if(key==='self'){
      viz.innerHTML='<div class="ai-words"><span>The</span><span>gauge</span><span class="masked" id="missing-word"></span><span>is</span><span>SU(3).</span></div>';
      controls.innerHTML='<button class="btn" id="reveal" type="button"></button>';
      $('reveal').onclick=()=>{revealed=!revealed;drawLearning()};
    } else if(key==='rl'){
      viz.innerHTML='<div class="ai-bandit"><div>Action A<strong id="arm-a">—</strong><small id="count-a">0 trials</small><button data-arm="0" type="button">Choose A</button></div><div>Action B<strong id="arm-b">—</strong><small id="count-b">0 trials</small><button data-arm="1" type="button">Choose B</button></div></div><p id="reward" class="small" role="status"></p>';
      controls.innerHTML='<button class="btn" id="bandit-reset" type="button">Reset experience</button>';
      bind('[data-arm]','arm',i=>{i=+i;const reward=Math.random()<(i===0?.3:.7)?1:0; trials[i]++;wins[i]+=reward;lastReward='Action '+(i===0?'A':'B')+' returned reward '+reward+'.';drawLearning()});
      $('bandit-reset').onclick=()=>{trials=[0,0];wins=[0,0];lastReward='';drawLearning()};
    } else {
      canvasIn('learning-viz','Double-well action and corresponding unnormalized Boltzmann weight');
      controls.innerHTML='<a href="../normalizing-flows/index.html">Explore action-based sampling in the flow lesson →</a>';
    }
    drawLearning();
  }
  function drawLearning(){
    const canvas=$('learning-canvas');
    if(learning==='self') { $('missing-word').textContent=revealed?'group':'[MASK]'; $('reveal').textContent=revealed?'Hide word':'Reveal training target';return; }
    if(learning==='rl') { ['a','b'].forEach((k,i)=>{$('arm-'+k).textContent=trials[i]?(wins[i]/trials[i]).toFixed(2):'—';$('count-'+k).textContent=trials[i]+' trials'});$('reward').textContent=lastReward||'Choose an action to receive a reward.';return; }
    if(!canvas)return;
    const {p,line,dot,txt,path}=painter(canvas);
    if(learning==='supervised'){
      const X=x=>55+570*x,Y=y=>305-250*y/1.4;
      line(55,305,640,305,p['text-muted']);line(55,305,55,35,p['text-muted']);
      for(let i=0;i<6;i++){line(X(i/5),305,X(i/5),40,p.border);txt((i/5).toFixed(1),X(i/5),326,p['text-muted'],14)}
      labelled.forEach(([x,y])=>{dot(X(x),Y(y),5,p['series-1']);line(X(x),Y(y),X(x),Y(.15+slope*x),p['series-2'],1,.6)});
      path([[X(0),Y(.15)],[X(1),Y(.15+slope)]],p['series-2'],3);
      txt('Labelled examples',140,22,p['series-1'],16);txt('Prediction',510,22,p['series-2'],16);
      $('slope-value').textContent=slope.toFixed(2);$('mse').textContent=(labelled.reduce((sum,[x,y])=>sum+(y-.15-slope*x)**2,0)/labelled.length).toFixed(4);
    } else if(learning==='unsupervised'){
      const X=x=>45+590*x,Y=y=>320-280*y;const centers=[[.27,.64],[.73,.36]];
      clusterPoints.forEach(([x,y])=>{const ds=centers.map(([a,b])=>(a-x)**2+(b-y)**2);dot(X(x),Y(y),5,clustered?p[ds[0]<ds[1]?'series-1':'series-2']:p['text-muted'],.75)});
      if(clustered)centers.forEach(([x,y],i)=>{line(X(x)-11,Y(y),X(x)+11,Y(y),p['text'],3);line(X(x),Y(y)-11,X(x),Y(y)+11,p['text'],3);txt('Centre '+(i+1),X(x),Y(y)-24,p.text,15)});
      txt(clustered?'Nearest-centre assignments':'No labels supplied',340,25,p['text-muted']);
      $('cluster-toggle').textContent=clustered?'Hide cluster assignments':'Assign to nearest centres';
    } else {
      const X=x=>55+(x+2)*142.5;const energy=x=>2*(x*x-1)**2;
      line(55,305,625,305,p['text-muted']);path(Array.from({length:201},(_,i)=>{const x=-2+i*.02;return [X(x),305-Math.min(6,energy(x))*40]}),p['series-2']);
      path(Array.from({length:201},(_,i)=>{const x=-2+i*.02;return [X(x),305-210*Math.exp(-energy(x))]}),p['series-1']);
      txt('Action S(x), clipped',160,26,p['series-2']);txt('Weight exp(−S)',502,26,p['series-1']);txt('x',340,331,p['text-muted']);
    }
  }
  bind('[data-learning]','learning',setLearning);setLearning('supervised');

  let arch='mlp';
  const archInfo={
    mlp:['Dense layers','Every neuron in a dense layer receives all features from the preceding layer.','Move the slider to highlight a hidden neuron and its inputs.','Flexible, but does not automatically exploit spatial structure.'],
    cnn:['Shared local filter','A convolution uses the same small filter at different locations.','Move the filter across the central row; only its local patch contributes to the highlighted output.','Local structure and weight sharing make CNNs useful for lattices.'],
    rnn:['Recurrent state','A recurrent network reuses a state as it reads a sequence.','Select a time step to see its current input and previous hidden state.','Sequential dependence can be costly for long sequences.'],
    transformer:['Attention across tokens','A token combines information from other tokens using learned attention weights.','Select a query token. Line strengths are illustrative attention weights, not a trained model.','Attention provides a direct route for distant information; dense attention can be expensive.'],
    gnn:['Messages on a graph','Nodes update using information from neighbouring nodes.','Select a node to highlight its one-hop neighbours.','The graph specifies which connections exchange information.']
  };
  function setArch(key) {
    arch=key;pressed('[data-arch]','arch',key);const [title,desc,caption,note]=archInfo[key];
    $('arch-title').textContent=title;$('arch-text').textContent=desc;$('arch-caption').textContent=caption;$('arch-note').textContent=note;
    $('arch-label').textContent=key==='cnn'?'Filter position':key==='rnn'?'Time step':key==='transformer'?'Query token':'Selected node';
    $('arch-index').max=key==='cnn'?4:4;$('arch-index').value=2;drawArch();
  }
  function drawArch(){
    const {p,line,dot,txt,rect,arrow}=painter($('arch-canvas')),k=+$('arch-index').value,blue=p['series-1'],orange=p['series-2'];
    if(arch==='mlp'){
      const ys=n=>Array.from({length:n},(_,i)=>180+(i-(n-1)/2)*53),a=ys(4),b=ys(5),d=ys(3);
      a.forEach(y=>b.forEach((z,i)=>line(115,y,340,z,i===k?blue:p.border,i===k?3:1.5)));
      b.forEach((y,i)=>d.forEach(z=>line(340,y,565,z,i===k?orange:p.border,i===k?3:1.5)));
      [a,b,d].forEach((set,j)=>set.forEach((y,i)=>dot([115,340,565][j],y,12,j===1&&i===k?orange:blue,.9)));
      ['Inputs','Hidden features','Outputs'].forEach((s,i)=>txt(s,[115,340,565][i],330,p['text-muted']));
    } else if(arch==='cnn'){
      const start=36,size=45;
      for(let j=0;j<5;j++)for(let i=0;i<7;i++){const inPatch=j>=1&&j<=3&&i>=k&&i<=k+2;rect(start+i*size,65+j*size,size-2,size-2,inPatch?blue:p['bg-soft'],p.border);txt(String((i*3+j*2)%9),start+i*size+21,65+j*size+21,inPatch?'#fff':p.text,16)}
      arrow(371,177,443,177,p['text-muted']);
      for(let j=0;j<3;j++)for(let i=0;i<5;i++)rect(452+i*34,122+j*34,32,32,j===1&&i===k?orange:p['bg-soft']);
      txt('Input grid',192,311,p['text-muted']);txt('Feature map',537,247,p['text-muted']);
    } else if(arch==='rnn'){
      for(let i=0;i<5;i++){const x=73+133*i;rect(x-27,58,54,48,p['bg-soft']);txt('x'+(i+1),x,82);arrow(x,108,x,157,i===k?orange:p.border,3);rect(x-32,158,64,55,i===k?blue:p['bg-soft']);txt('h'+(i+1),x,185,i===k?'#fff':p.text);if(i<4)arrow(x+32,185,x+100,185,i+1===k?orange:p['text-muted'],2);arrow(x,214,x,258,p.border);txt('y'+(i+1),x,277)}
      txt('Input sequence → hidden states → outputs',340,332,p['text-muted']);
    } else if(arch==='transformer'){
      const xs=[70,205,340,475,610];
      xs.forEach((x,i)=>{rect(x-45,35,90,43,i===k?blue:p['bg-soft']);txt('Token '+(i+1),x,57,i===k?'#fff':p.text,15);const w=.2+.8*Math.exp(-.75*Math.abs(k-i));line(xs[k],80,x,262,blue,2+6*w,.2+.8*w);rect(x-45,264,90,43,p['bg-soft']);txt('Token '+(i+1),x,285,p.text,15)});txt('Illustrative attention connections',340,335,p['text-muted']);
    } else {
      const nodes=[[115,95],[295,48],[535,120],[170,265],[450,280]], edges=[[0,1],[0,3],[1,2],[1,3],[2,4],[3,4]];
      edges.forEach(([a,b])=>line(...nodes[a],...nodes[b],a===k||b===k?orange:p.border,a===k||b===k?5:2));
      nodes.forEach(([x,y],i)=>{dot(x,y,26,i===k?orange:blue,.9);txt(String(i+1),x,y,'#fff',19)});
      txt('Messages pass along graph edges',340,334,p['text-muted']);
    }
  }
  bind('[data-arch]','arch',setArch);$('arch-index').oninput=drawArch;setArch('mlp');
  let gen='flow', phase=.5, arIndex=0, arValues=[];
  const genInfo={
    flow:['Move points with an invertible map','Transform a simple base density with a reversible mapping.',['Noise','Invertible transformation','Generated sample'],'A tractable Jacobian gives the generated density. Designing expressive, invertible architectures is difficult.','Adjust the strength of an example invertible shear: y → y + 0.85·t·(x²−1). Points retain their identity.'],
    diffusion:['From structure to noise','A diffusion model learns to reverse a process that gradually destroys structure with random noise.',['Noise','Repeated denoising','Generated sample'],'Many model evaluations may be needed. Standard denoising training uses target examples.','This shows actual forward Gaussian noising of a two-mode cloud, not a trained reverse process. Move the slider toward zero to visualize the reverse direction.'],
    matching:['Learn a velocity field','Flow matching trains a continuous vector field to follow a prescribed probability path.',['Easy samples','Learned velocity','Target-like samples'],'Standard flow matching needs suitable target examples or transport supervision.','Straight-line interpolation between paired Euclidean points is illustrated. No vector field is trained here.'],
    ar:['Generate one variable at a time','An autoregressive model writes a joint density as a product of conditional densities.',['First variable','Conditional next variable','Complete sample'],'Density evaluation can be direct, but sequential generation can be slow on large lattices.','Toy binary chain: the first bit is uniform; each later bit copies the previous one with probability 0.8.'],
    vae:['Encode and decode','A variational autoencoder learns a latent distribution and a probabilistic decoder.',['Data','Latent distribution','Reconstruction or generation'],'The marginal likelihood is generally not directly tractable; latent compression and training can lose information.','Schematic of encoding and decoding; selection highlights the stage, not an actual trained model.'],
    gan:['Generator versus discriminator','A generator creates examples while a discriminator learns to distinguish real from generated data.',['Noise → generator','Real or generated?','Adversarial feedback'],'Training may be unstable, missing modes, and generated densities are generally not tractable.','Schematic adversarial training loop.'],
    energy:['Sample an energy landscape','An energy-based model represents probability through an energy: p(x) ∝ exp(−E(x)/T).',['Energy function','Sampling algorithm','Samples'],'Knowing the energy does not make sampling easy. In physics the action is often already known.','Change temperature in a toy double-well energy. The plotted density is numerically normalized on the displayed interval.']
  };
  function setGen(key) {
    gen=key;phase=key==='energy'?1:.5;
    pressed('[data-gen]','gen',key);
    const [title,desc,nodes,note,cap]=genInfo[key];
    $('gen-title-local').textContent=title;$('gen-text').textContent=desc;flow('gen-flow',nodes);$('gen-note').textContent=note;$('gen-caption').textContent=cap;
    $('gen-link').innerHTML=key==='flow'?'<a href="../normalizing-flows/index.html">Try the full normalizing-flow lesson →</a>':'';
    $('gen-controls').replaceChildren();
    if(['flow','diffusion','matching','energy'].includes(key)){
      const label={flow:'Transformation strength',diffusion:'Noise level',matching:'Interpolation time',energy:'Temperature'}[key];
      $('gen-controls').innerHTML='<label for="phase">'+label+' = <output id="phase-value"></output></label><input id="phase" type="range">';
      const input=$('phase');input.min=key==='energy'?.2:0;input.max=key==='energy'?3:1;input.step=.05;input.value=phase;input.oninput=()=>{phase=+input.value;drawGen()};
    } else if(key==='ar'){
      arIndex=0;arValues=[];
      $('gen-controls').innerHTML='<div class="ai-mini-actions"><button class="btn primary" id="ar-next" type="button">Generate next bit</button><button class="btn" id="ar-reset" type="button">Reset</button></div><p class="small" id="ar-status" role="status"></p>';
      $('ar-next').onclick=()=>{if(arIndex>=6)return;arValues.push(arIndex===0?(Math.random()<.5?0:1):(Math.random()<.8?arValues[arIndex-1]:1-arValues[arIndex-1]));arIndex++;drawGen()};
      $('ar-reset').onclick=()=>{arIndex=0;arValues=[];drawGen()};
    } else if(key==='vae'){
      phase=0;$('gen-controls').innerHTML='<label for="phase">Inspect stage: <output id="phase-value"></output></label><input id="phase" type="range" min="0" max="2" step="1" value="0">';
      $('phase').oninput=()=>{phase=+$('phase').value;drawGen()};
    }
    drawGen();
  }
  function drawGen(){
    const {p,line,dot,txt,rect,arrow,path}=painter($('gen-canvas')),blue=p['series-1'],orange=p['series-2'],green=p['series-3'];
    if(['flow','diffusion','matching'].includes(gen)){
      const X=(x,i)=>[170,510][i]+x*31,Y=y=>187-y*31;
      [0,1].forEach(i=>{rect(i?365:25,35,290,295,p['bg-elev']);line(X(0,i),55,X(0,i),312,p.border);line(X(-4.25,i),Y(0),X(4.25,i),Y(0),p.border)});
      txt(gen==='diffusion'?'Structured samples':'Base samples',170,19,p.text,17);
      txt(gen==='diffusion'?'Noised samples':gen==='matching'?'Interpolated samples':'Mapped samples',510,19,p.text,17);
      const clipDot=(x,y,i,col)=>{if(Math.abs(x)<4.5&&Math.abs(y)<4.5)dot(X(x,i),Y(y),3,col,.7)};
      cloud.forEach(([x,y],i)=>{
        const x1=(i%2?1.65:-1.65)+.52*x,y1=.55*y;
        if(gen==='flow'){clipDot(x,y,0,blue);clipDot(x,y+.85*phase*(x*x-1),1,orange)}
        else if(gen==='diffusion'){clipDot(x1,y1,0,blue);const a=Math.cos(phase*Math.PI/2),b=Math.sin(phase*Math.PI/2);clipDot(a*x1+b*extra[i][0],a*y1+b*extra[i][1],1,orange)}
        else {clipDot(x,y,0,blue);clipDot((1-phase)*x+phase*x1,(1-phase)*y+phase*y1,1,orange)}
      });
      arrow(318,180,360,180,p.text);$('phase-value').textContent=phase.toFixed(2);
      txt('Points outside the fixed axes are not shown.',340,347,p['text-muted'],14);
    } else if(gen==='ar'){
      for(let i=0;i<6;i++){const x=28+105*i;rect(x,130,71,70,i<arIndex?blue:p['bg-soft']);txt(i<arIndex?String(arValues[i]):'?',x+35,165,i<arIndex?'#fff':p['text-muted'],26);txt('x'+(i+1),x+35,220,p['text-muted']);if(i<5)arrow(x+73,165,x+102,165,p['text-muted']);}
      txt('p(x) = p(x₁) p(x₂ | x₁) …',340,70,p.text,22);
      $('ar-next').disabled=arIndex>=6;$('ar-status').textContent=arIndex===6?'Complete sample: '+arValues.join(' '):'Generated '+arIndex+' of 6 bits.';
    } else if(gen==='vae'){
      const labels=['Data','Latent z','Decoder output'],xs=[30,255,480];
      for(let i=0;i<3;i++){rect(xs[i],108,170,120,i===phase?p['bg-soft']:p['bg-elev'],i===phase?blue:p.border);txt(labels[i],xs[i]+85,258,p.text);if(i<2)arrow(xs[i]+172,168,xs[i+1]-3,168,p['text-muted'])}
      for(let i=0;i<18;i++){dot(55+(i%6)*23,130+Math.floor(i/6)*35,4,blue,.75);dot(505+(i%6)*23,130+Math.floor(i/6)*35,4,orange,.75)}
      cloud.slice(0,50).forEach(([x,y])=>dot(340+x*16,168+y*14,2.5,green,.65));
      txt('Encode',227,89,p['text-muted']);txt('Decode',452,89,p['text-muted']);$('phase-value').textContent=labels[phase];
    } else if(gen==='gan'){
      rect(35,54,170,62,p['bg-soft']);txt('Random noise',120,85);
      rect(35,180,170,65,p['bg-soft'],blue);txt('Generator',120,212,blue);
      rect(270,180,170,65,p['bg-soft'],orange);txt('Generated data',355,212,orange);
      rect(270,54,170,62,p['bg-soft']);txt('Real data',355,85);
      rect(500,118,155,70,p['bg-soft'],green);txt('Discriminator',577,153,green,16);
      arrow(120,118,120,178);arrow(207,212,268,212);arrow(442,85,498,142);arrow(442,212,498,165);
      line(577,190,577,290,green);line(577,290,120,290,green);arrow(120,290,120,247,green);txt('Feedback from discriminator',350,317,green);
    } else {
      const E=x=>2*(x*x-1)**2, X=x=>55+(x+2)*142.5;
      const grid=Array.from({length:401},(_,i)=>-2+i*.01);
      const w=grid.map(x=>Math.exp(-E(x)/phase)),norm=w.reduce((a,b,i)=>a+b*(i===0||i===w.length-1?.5:1),0)*.01;
      const peak=Math.max(...w)/norm;
      line(55,300,625,300,p['text-muted']);path(grid.map(x=>[X(x),300-Math.min(7,E(x))*34]),orange,2.5);path(grid.map((x,i)=>[X(x),300-(w[i]/norm)/peak*200]),blue,3);
      txt('Energy (clipped)',164,27,orange);txt('Density (scaled to peak)',478,27,blue);txt('−2',55,323,p['text-muted']);txt('0',340,323,p['text-muted']);txt('2',625,323,p['text-muted']);$('phase-value').textContent=phase.toFixed(2);
    }
  }
  bind('[data-gen]','gen',setGen);setGen('flow');
  flow('physics-flow',['Independent reference links','Learn a correlated transformation','Gauge configurations ∝ exp(−S)']);
  function drawPhysics(){
    const rho=+$('rho').value,{p,line,dot,txt,path}=painter($('physics-canvas'));
    const X=x=>290+62*x,Y=y=>201-46*y;
    for(let i=-3;i<=3;i++){line(X(i),63,X(i),339,p.border);line(X(-3),Y(i),X(3),Y(i),p.border);txt(String(i),X(i),350,p['text-muted'],12)}
    cloud.forEach(([x,y])=>{const v=rho*x+Math.sqrt(1-rho*rho)*y;if(Math.abs(x)<=3&&Math.abs(v)<=3)dot(X(x),Y(v),3.8,p['series-1'],.65)});
    const G=x=>Math.exp(-x*x/2);
    path(Array.from({length:101},(_,i)=>{const x=-3+i*.06;return [X(x),57-36*G(x)]}),p['series-2'],2.5);
    path(Array.from({length:101},(_,i)=>{const y=-3+i*.06;return [492+70*G(y),Y(y)]}),p['series-2'],2.5);
    txt('Same N(0,1) marginal densities',290,11,p['series-2'],15);
    txt('x',98,350,p['text-muted'],13);txt('y',88,200,p['text-muted'],13);
    txt('Joint samples',575,300,p['series-1'],15);
    $('rho-value').textContent=rho.toFixed(2);
  }
  $('rho').oninput=drawPhysics;drawPhysics();
  function sector(){
    const r=+$('sector').value,q=1-r,rev=r*Math.log(2*r)+q*Math.log(2*q),fwd=-.5*Math.log(4*r*q),chi=.25/r+.25/q-1;
    $('sector-value').textContent=(100*r).toFixed(1)+'%';
    $('rev-kl').textContent=rev.toFixed(3);$('fwd-kl').textContent=fwd.toFixed(3);$('chi').textContent=chi.toFixed(3);$('ess').textContent=(100/(1+chi)).toFixed(1)+'%';
    $('sector-bars').innerHTML=[['Target',.5],['Generated',r]].map(([label,v])=>'<div class="sector-track"><span>'+label+'</span><div role="img" aria-label="'+label+': sector A '+(100*v).toFixed(1)+' percent, sector B '+(100*(1-v)).toFixed(1)+' percent"><span class="sector-a" style="width:'+(100*v)+'%"></span><span class="sector-b" style="width:'+(100*(1-v))+'%"></span></div></div>').join('')+'<p class="small muted">Blue: sector A · Orange: sector B</p>';
  }
  $('sector').oninput=sector;sector();
  function redraw(){if(step===1)drawLearning();else if(step===2)drawArch();else if(step===3)drawGen();else if(step===4)drawPhysics()}
  document.addEventListener('themechange',redraw);
  showStep(0);
})();
