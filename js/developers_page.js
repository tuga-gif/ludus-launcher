(function(){

    var TOPICS = [
      {
        id: 0,
        title: "I want to add my manifest source",
        index: "001 · SOURCES",
        image: "img/Manifest.png",
        imagePainel: "img/Manifest direita.png",
        body: "To add your manifest source, follow the steps below:",
        steps: [
          { n:"01", text:"Contact us through our Discord by opening a ticket on our <strong>Discord server</strong>." },
          { n:"02", text:"Present your source and the available games. Example: The source must be trusted by the community and have been published for at least 2 to 4 months." },
          { n:"03", text:"Explain how your code works and provide the link or access code required for site integration (do not share the secret code, only basic access)." },
          { n:"04", text:"After approval and addition, you will be notified." }
        ],
        code: null
      },
  {
  id: 1,
  title: "I want to add my GameLibrary source",
  index: "002 · SOURCES",
  image: "img/GameLibrary.png",
  imagePainel: "img/GameLibrary direita.png",
  body: "To add your GameLibrary source, follow the steps below:",
  steps: [
    { n: "01", text: "Contact us through our Discord by opening a ticket on our <strong>Discord server</strong>." },
    { n: "02", text: "Present your source and the available games. The source must be <strong>trusted</strong> by the community and have been published for at least <strong>2 to 4 months</strong>." },
    { n: "03", text: "Explain how your code works and provide the link or access code required for site integration (do not share the secret code, only basic access)." },
    { n: "04", text: "After approval and addition, you will be notified." }
  ],
        code: null
      },
    {
  id: 2,
  title: "How to get access to our Manifest API",
  index: "003 · API",
  image: "img/API.png",
  imagePainel: "img/API direita.png",
  body: "Access to our Manifest API is restricted and controlled to ensure security and quality. To get access, follow the steps below:",
  steps: [
    { n: "01", text: "Join our Discord server and open a support ticket." },
    { n: "02", text: "Present your project and explain how you intend to use the Manifest API." },
    { n: "03", text: "Our team will review the request and initiate a negotiation for possible access." },
    { n: "04", text: "After approval, the necessary credentials and integration instructions will be provided." }
  ],
     code: null
      },
     {
  id: 3,
  title: "How to get access to the Correção API",
  index: "004 · API",
  image: "img/API.png",
  imagePainel: "img/API direita.png",
  body: "Access to the Correção API is restricted and controlled to ensure security and proper use. To request access, follow the steps below:",
  steps: [
    { n: "01", text: "Join our Discord server and open a support ticket." },
    { n: "02", text: "Explain your project and how you intend to use the Correção API." },
    { n: "03", text: "Our team will review the request and may initiate a negotiation to grant access." },
    { n: "04", text: "After approval, the necessary credentials and integration instructions will be provided." }
  ],
        code: null
      },
     {
  id: 4,
  title: "How to get access to the Nexus API",
  index: "005 · API",
  image: "img/API.png",
  imagePainel: "img/API direita.png",
  body: "Access to the Nexus API is restricted and controlled to ensure security and responsible use. To request access, follow the steps below:",
  steps: [
    { n: "01", text: "Join our Discord server and open a support ticket." },
    { n: "02", text: "Describe your project and explain how you intend to use the Nexus API." },
    { n: "03", text: "Our team will review the request and may initiate a negotiation to grant access." },
    { n: "04", text: "After approval, the necessary credentials and integration instructions will be provided." }
  ],
       code: null
      },
     {
  id: 5,
  title: "How to join the team",
  index: "006 · TEAM",
  image: "img/Team.png",
  imagePainel: "img/Team direita.png",
  body: "If you want to join our team, the application process is done directly through our Discord. Follow the steps below:",
  steps: [
    { n: "01", text: "Join our Discord server and open a support ticket." },
    { n: "02", text: "Introduce yourself and describe your skills, experience, and area of interest." },
    { n: "03", text: "Talk with our team so we can evaluate your profile and align expectations." },
    { n: "04", text: "After review, we will get back to you with the decision and next steps." }
  ],
       code: null
      }
    ];

    var current = 0;
    var isAnimating = false;

    function buildCarousel(){
      var stage = document.getElementById('carousel-stage');

      var oldCards = stage.querySelectorAll('.card');
      oldCards.forEach(function(c){ c.remove(); });

      var n = TOPICS.length;
      TOPICS.forEach(function(topic, i){
        var card = document.createElement('div');
        card.className = 'card' + (i===current?' active':'');
        card.dataset.idx = i;
        card.innerHTML =
          '<div class="card-bg"></div>' +
          (topic.image
            ? '<img class="card-img" src="'+topic.image+'" alt="">'
            : '<div class="card-placeholder"><div class="card-placeholder-inner"></div></div>'
          ) +
          '<div class="card-gradient"></div>' +
          '<div class="card-content">' +
            '<span class="card-index">'+topic.index+'</span>' +
            '<div class="card-title">'+topic.title+'</div>' +
            '<span class="card-btn">See more</span>' +
          '</div>';
        card.addEventListener('click', function(){ goTo(parseInt(card.dataset.idx)); });
        stage.appendChild(card);
      });

      positionCards();
      buildDots();
    }

    function positionCards(){
      var cards = document.querySelectorAll('.card');
      var n = TOPICS.length;
      cards.forEach(function(card, i){
        var offset = i - current;

        while(offset > n/2)  offset -= n;
        while(offset < -n/2) offset += n;

        var absOff = Math.abs(offset);
        var sign = offset >= 0 ? 1 : -1;

        var tx, tz, ry, sc, op, zi;
        if(offset === 0){
          tx=0; tz=0; ry=0; sc=1; op=1; zi=10;
        } else if(absOff===1){
          tx = sign*56; tz=-140; ry= -sign*28; sc=0.82; op=0.75; zi=8;
        } else if(absOff===2){
          tx = sign*95; tz=-260; ry= -sign*42; sc=0.66; op=0.4; zi=6;
        } else {
          tx = sign*120; tz=-350; ry= -sign*52; sc=0.52; op=0.12; zi=4;
        }

        card.style.transform = 'translateX('+tx+'%) translateZ('+tz+'px) rotateY('+ry+'deg) scale('+sc+')';
        card.style.opacity = op;
        card.style.zIndex = zi;
        card.className = 'card' + (offset===0?' active':'');
      });
    }

    function buildDots(){
      var dotsEl = document.getElementById('carousel-dots');
      dotsEl.innerHTML='';
      TOPICS.forEach(function(_,i){
        var d=document.createElement('div');
        d.className='dot'+(i===current?' active':'');
        d.onclick=function(){ goTo(i); };
        dotsEl.appendChild(d);
      });
    }

    function navigate(dir){
      var next = (current + dir + TOPICS.length) % TOPICS.length;
      goTo(next, dir);
    }

    function goTo(idx, hint){
      if(idx===current) return;
      if(isAnimating) return;
      isAnimating=true;

      var dir = hint !== undefined ? hint : (idx > current ? 1 : -1);
      current = idx;

      positionCards();
      buildDots();
      updateContent(dir);

      setTimeout(function(){ isAnimating=false; }, 500);
    }

    function updateContent(dir){
      var topic = TOPICS[current];

      var inner = document.getElementById('content-inner');
      var outAnim = dir > 0 ? 'slide-out-left'  : 'slide-out-right';
      var inAnim  = dir > 0 ? 'slide-in-right'  : 'slide-in-left';

      inner.className = outAnim;
      setTimeout(function(){
        inner.className = '';
        renderContent(topic);
        inner.className = inAnim;
        setTimeout(function(){ inner.className=''; }, 400);
      }, 220);

      document.getElementById('cb-count').textContent =
        String(current+1).padStart(2,'0') + ' / ' + String(TOPICS.length).padStart(2,'0');
    }

    function renderContent(topic){
      document.getElementById('ct-index').textContent = topic.index;
      document.getElementById('ct-title').innerHTML   = topic.title.replace(' ', '<br>');
      document.getElementById('ct-body').textContent  = topic.body;

      var stepsEl = document.getElementById('ct-steps');
      var html = '';
      topic.steps.forEach(function(s){
        html += '<div class="step"><span class="step-num">'+s.n+'</span><div class="step-text">'+s.text+'</div></div>';
      });
      if(topic.code){

        var colored = topic.code
          .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
          .replace(/(#[^\n]+)/g,'<span class="cc">$1</span>')
          .replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g,'<span class="cs">$1</span>')
          .replace(/\b(def|return|import|from|if|else|elif|for|in|and|or|not|True|False|None)\b/g,'<span class="ck">$1</span>');
        html += '<div class="code-block">'+colored+'</div>';
      }
      stepsEl.innerHTML = html;

      var imgWrap = document.getElementById('content-image');
      var painelImg = topic.imagePainel || topic.image;
      if(painelImg){
        imgWrap.innerHTML = '<img src="'+painelImg+'" alt=""><div id="img-overlay"></div>';
      } else {
        imgWrap.innerHTML =
          '<div class="img-placeholder"><div class="img-placeholder-grid"></div></div>' +
          '<div id="img-overlay"></div>';
      }
    }

    document.addEventListener('keydown', function(e){
      if(e.key==='ArrowLeft')  navigate(-1);
      if(e.key==='ArrowRight') navigate(1);
    });

    buildCarousel();
    renderContent(TOPICS[0]);

  })();
