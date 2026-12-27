/* Independent, illustrative details for the three study areas. Coordinates are in
   the same local metre system as the source packs. No edits to the source grids. */
window.XSNearviewLife = (() => {
  'use strict';
  const views={
    mingyuewan:{label:'枇杷摊',camera:{target:[-279.37,8.24,4757.44],distance:5.24,bearing:.53,pitch:.21}},
    jiangdong:{label:'瓜棚',camera:{target:[6211.8,4.44,-2267.6],distance:8.4,bearing:-.43,pitch:.215}},
    'southwest-shore':{label:'泊船',camera:{target:[-3035.41,.76,4237.55],distance:9.4,bearing:-.82,pitch:.23}}
  };
  const wood=0x895936, dark=0x563a2a, bark=0x65432e, oak=0xb48049, straw=0xdbab61;
  const iron=0x3d4746, teal=0x326963, ivory=0xf3e5c4, clay=0xb65c3b;
  const sides=[-1,1], foliage=[0x477438,0x739439,0x64893d,0x92a644,0x386342];
  const fruit=[0xffae34,0xf69824,0xffcc4d,0xf39229,0xffb12a];
  const mooring={x:-3035.74,z:4237.32,yaw:-.41,posts:[[-3038.23,4235.24],[-3033.08,4237.46]]};

  // Local +z faces out. y is the bottom of each piece. Work in one batch per
  // neighbourhood, including rotated pieces and their normals.
  function frame(batch,x,y,z,yaw) {
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const point=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos];
    const box=(u,h,v,w,t,d,c)=>{
      const p=batch.positions, n=batch.normals, start=p.length;
      if(h<=.012 && batch.feet) {
        const [px,pz]=point(u,v);
        if(Math.abs(y+h-batch.ground(px,pz))<.25)
          batch.feet.push({x:px,z:pz,r:Math.min(.62,.24+Math.max(w,d)*.38)});
      }
      batch.box(u,h+t/2,v,w,t,d,c);
      for(let i=start;i<p.length;i+=3) {
        const a=p[i], b=p[i+2], nx=n[i],nz=n[i+2];
        p[i]=x+a*cos+b*sin; p[i+1]+=y; p[i+2]=z-a*sin+b*cos;
        n[i]=nx*cos+nz*sin; n[i+2]=nz*cos-nx*sin;
        // Darken undersides and the lower edges of large vertical faces.
        const shade=c===0xffe2a6 ? 1 : n[i+1]===1 ? 1.05 : n[i+1]===-1 ? .62 :
          .9+.075*nx-(p[i+1]<y+h+t*.5 ? Math.min(.24,t*.55) : 0);
        for(let k=i;k<i+3;k++) batch.colors[k]=Math.min(1,batch.colors[k]*shade);
      }
    };
    box.at=(u,h,v,turn=0)=>{
      const [a,b]=point(u,v);
      return frame(batch,a,y+h,b,yaw+turn);
    };
    box.floor=(u,v)=>batch.ground(...point(u,v))-y;
    box.bulb=(u,h,v,w,t,d)=>{
      const [a,b]=point(u,v);
      batch.bulb=new THREE.Vector3(a,y+h+t*.5,b);
      box(u,h,v,w,t,d,0xffe2a6);
    };
    return box;
  }

  function stool(b,w=.44,h=.42) {
    for(const s of sides) {
      b(s*(w/2-.09),0,0,.075,h-.06,.29,wood);
      b(0,h-.065,s*.091,w,.065,.174,s>0?oak:0xb98955);
    }
    b(0,h*.35,0,w-.1,.065,.07,bark);
  }

  function crate(b,fill=0) {
    b(0,0,0,.67,.055,.46,dark);
    for(const s of sides) {
      for(const t of sides) b(s*.28,.052,t*.182,.059,.24,.05,wood);
      for(let i=0;i<3;i++) {
        b(0,.048+.086*i,s*.224,.68,.066,.033,i===1 ? 0xb77f45 : oak);
        b(s*.324,.048+.086*i,0,.036,.066,.413,i===1 ? 0xa36936 : straw);
      }
    }
    if(!fill) return;
    b(0,.16,0,.59,.092,.39,0xa9621a);
    for(let j=-1;j<=1;j++) for(let i=-2;i<=2;i++) {
      const k=(i+2)*3+j+1+fill;
      const x=i*.114+.01*Math.sin(k), z=j*.114;
      const h=.24+.029*Math.cos(k)+.042*(2-Math.abs(i)-Math.abs(j));
      b(x,.217,z,.103,h-.12,.103,fruit[k%5]);
      if(k%4===1) b(x+.024,h-.119+.102,z,.083,.029,.044,foliage[k%5]);
    }
  }

  function basket(b,full) {
    b(0,0,0,.35,.09,.35,wood);
    for(let i=0;i<4;i++) {
      const w=.4+.031*i;
      b(0,.09+i*.054,0,w,.055,w,i%2 ? 0xbd843b : straw);
    }
    b(0,.306,0,.54,.047,.54,oak);
    b(0,.353,0,.463,.006,.463,0x69432b);
    for(const s of sides) b(s*.246,.31,0,.042,.267,.045,straw);
    b(0,.56,0,.52,.044,.045,0xc99244);
    if(full) for(let i=0;i<4;i++) for(let j=0;j<4;j++)
      b((i-1.5)*.11,.355,(j-1.5)*.11,.098,.067+.042*Math.sin(i+j),.099,fruit[(i*2+j)%5]);
  }

  function cat(b,fur=0xda8737) {
    const white=0xf6e8c7;
    b(0,0,0,.235,.28,.28,fur);
    b(0,.092,.121,.145,.169,.059,white);
    for(const s of sides) {
      b(.075*s,0,.116,.073,.053,.129,white);
      b(.087*s,.432,.064,.073,.094,.083,fur);
      b(.103*s,.523,.05,.041,.035,.068,fur);
      b(.09*s,.449,.107,.04,.045,.012,0xd87d65);
      b(.068*s,.349,.185,.031,.042,.016,0x2e3327);
      for(const y of [.305,.329]) b(.131*s,y,.189,.093,.008,.012,white);
    }
    b(0,.26,.068,.283,.199,.229,fur);
    b(0,.281,.186,.139,.068,.026,white);
    b(0,.339,.205,.036,.025,.02,0x7f422d);
    for(let j=-1;j<=1;j++) b(j*.055,.415,.181,.026,.046,.018,0x9e542b);
    b(.17,.014,-.08,.23,.067,.08,fur);
    b(.256,.02,.004,.07,.062,.154,fur);
    b(.256,.068,.072,.068,.059,.076,white);
  }

  // 枇杷, drawn on a 13-column grid. Keep it readable offline without a font.
  const sign=[
    ['..#..#...#...','..#..#...#...','..#..#...#..#','######...#.#.',
     '..#..###.##..','.##..#...#...','.###.#...#...','#.#.##...#...',
     '#.#..#...#...','..#..#.#.#..#','..#..##..#..#','..#..#....##.'],
    ['..#..........','..#..########','..#..#..#...#','####.#..#...#',
     '..#..#..#...#','.##..########','.###.#.......','#.#.##.......',
     '#.#..#.......','..#..#......#','..#..#......#','..#...######.']
  ];
  function stall(b) {
    for(const s of sides) {
      for(const t of sides) {
        const h=t>0?2.04:2.45;
        b(s*1.07,-.06,t*.46,.096,h+.06,.096,wood);
        b(s*1.07,0,t*.46,.15,.12,.15,iron);
        b(s*1.07,h-.24,t*.46,.111,.083,.111,straw);
      }
      b(0,s>0?1.95:2.33,s*.46,2.38,.082,.096,bark);
      b(s*1.06,.22,0,.08,.09,.96,bark);
    }
    // Faded indigo canvas with narrow woven bands and a stepped valance.
    for(let i=-5;i<=5;i++) {
      const x=i*.243, c=i%2===0 ? 0x276877 : 0x438690;
      for(let j=0;j<8;j++) {
        const z=-.64+j*.189, y=2.45-j*.067;
        b(x,y,z,.243,.079,.19,c);
        if(i%2===0) b(x-.051,y+.078,z,.042,.009,.19,0xc9d6c4);
      }
      b(x,1.822,.764,.243,.178,.05,c);
      b(x,1.793,.764,.243,.032,.052,ivory);
      b(x,1.732,.764,.231,.062,.05,c);
    }
    b(0,.54,0,2.22,.13,.89,bark);
    b(0,.66,0,2.31,.075,.99,oak);
    for(let i=-5;i<=5;i++) b(i*.186,.215,.398,.18,.334,.059,i%2?0x94613e:wood);
    for(let i=-1;i<=1;i++) crate(b.at(i*.72,.735,.145),3+i);
    for(const s of sides) basket(b.at(s*.61,0,.74,s*.12),s===-1);
    // A pale paper light and a red cloth with a gold fruit sprig.
    b(-.88,1.63,.485,.04,.39,.04,dark);
    b.bulb(-.88,1.25,.485,.232,.41,.228);
    for(let j=0;j<2;j++) b(-.88,1.23+j*.407,.485,.248,.048,.244,wood);
    b(-.88,1.107,.485,.04,.133,.04,clay);
    b(.87,1.06,.623,.303,.81,.04,0xab432c);
    b(.87,1.053,.626,.326,.038,.065,straw);
    b(.87,1.675,.652,.09,.045,.03,0x94a952);
    for(const s of sides) b(.87+.041*s,1.57+s*.012,.65,.077,.083,.03,fruit[0]);
    for(const [i,glyph] of sign.entries()) for(const [j,row] of glyph.entries()) {
      for(const run of row.matchAll(/#+/g)) {
        const n=run[0].length;
        b(.87+(run.index-6+(n-1)*.5)*.018,1.522-j*.017-i*.222,.647,n*.018,.017,.013,ivory);
      }
    }
  }

  function tea(b) {
    stool(b,1.5,.59);
    b(-.14,.59,0,.75,.036,.33,0x663d29);
    b(-.15,.626,0,.175,.147,.175,0x854029);
    b(-.15,.773,0,.2,.037,.2,0xa6522d);
    b(-.15,.81,0,.053,.036,.053,bark);
    b(-.04,.703,0,.084,.053,.052,clay);
    b(.012,.738,0,.06,.065,.052,clay);
    b(-.273,.681,0,.098,.08,.04,clay);
    for(const x of [-.409,.133]) {
      b(x,.626,.048,.1,.088,.101,ivory);
      b(x,.686,.048,.105,.015,.105,0x377485);
      b(x,.714,.048,.078,.006,.078,wood);
    }
    stool(b.at(.58,0,.55,.42));
  }

  function laundry(b,palette=[0x528c9c,ivory,0xde9163,0x48647e]) {
    for(const s of sides) {
      b(1.68*s,-.21,0,.085,2.42,.085,oak);
      b(1.68*s,b.floor(1.68*s,0),0,.265,.2,.23,0x868375);
      b(1.68*s,1.99,0,.104,.14,.114,bark);
    }
    b(0,2.04,0,3.56,.056,.056,oak);
    for(const [x,color,width,h,shirt] of [[-1.18,palette[0],.42,.67,true],[-.43,palette[1],.68,1,false],
      [.3,palette[2],.38,.59,true],[1.046,palette[3],.63,.87,false]]) {
      b(x,2.067-h,0,width,h,.078,color);
      for(const s of sides) {
        b(x+s*width*.32,2.01,0,.045,.136,.115,oak);
        if(shirt) b(x+s*(width/2+.071),1.798,0,.143,.225,.078,color);
        else b(x,2.067-h+.104+s*.036,0,width,.032,.082,color===ivory ? teal : ivory);
      }
      if(shirt) b(x,2.015,.044,.148,.053,.025,ivory);
      b(x-width*.28,2.067-h-.018,.034,.055,h-.061,.029,color);
    }
  }

  function jar(b) {
    b(0,0,0,.438,.13,.438,0x644933);
    b(0,.13,0,.562,.44,.562,0x775039);
    b(0,.57,0,.495,.092,.495,0x94603a);
    b(0,.66,0,.53,.063,.53,0x583a2b);
    b(0,.723,0,.445,.009,.445,0x5b8c88);
    for(let j=0;j<3;j++) b(.06,.733,-.155+j*.038,.136-.029*j,.006,.024,0x9dbcb0);
  }

  function firewood(b) {
    for(const s of sides) b(s*.62,0,0,.087,.75,.49,bark);
    for(let j=0;j<4;j++) for(let i=0;i<7-j%2;i++) {
      const x=(i-3+.5*(j%2))*.161,h=j*.16,z=.03*Math.sin(j*9+i);
      b(x,h,z,.154,.154,.52,(i+j)%2 ? bark : dark);
      b(x,h+.018,z+.262,.118,.119,.012,[oak,0xb78d59,wood][(i+j*2)%3]);
    }
    b(0,.745,0,1.46,.085,.63,0x586364);
  }

  function bicycle(b) {
    for(const x of [-.524,.524]) {
      // Horizontal runs of an annulus share edges even at the diagonals.
      for(let j=-7;j<=7;j++) {
        const outer=Math.floor(Math.sqrt(56-j*j)),inner=Math.ceil(Math.sqrt(Math.max(0,35-j*j)));
        if(!inner) b(x,(7+j)*.043,0,(2*outer+1)*.043,.043,.052,0x282e30);
        else for(const s of sides)
          b(x+s*(outer+inner)*.0215,(7+j)*.043,0,(outer-inner+1)*.043,.043,.052,0x282e30);
      }
      b(x,.322,0,.548,.017,.019,0xaba694);
      b(x,.066,0,.019,.532,.021,0xaba694);
      b(x,.292,0,.078,.078,.116,iron);
    }
    b(-.28,.308,0,.49,.053,.057,teal);
    for(let k=0;k<9;k++) {
      b(-.52+k*.045,.32+k*.047,0,.076,.087,.055,teal);
      b(-.065-k*.011,.32+k*.052,0,.055,.063,.056,teal);
      b(-.065+k*.056,.32+k*.055,0,.073,.075,.057,teal);
      b(.524-k*.013,.328+k*.071,0,.052,.083,.056,teal);
    }
    b(-.155,.764,0,.052,.116,.062,iron);
    b(-.165,.863,0,.246,.057,.176,bark);
    b(.416,.93,0,.052,.058,.435,iron);
    b(.594,.708,0,.253,.19,.273,oak);
    b(.594,.884,0,.275,.044,.294,straw);
    b(.594,.928,0,.228,.008,.24,bark);
    b(-.52,.666,0,.435,.042,.177,iron);
    b(.02,0,.103,.034,.34,.038,iron);
  }

  function vine(b,high=2.86) {
    b(0,0,0,.079,high,.074,0x6d6738);
    for(let i=0;i<high/.095;i++) {
      const t=i*.095, u=.061*Math.sin(i*.36);
      b(u,t,.054,.101,.117,.077,foliage[i%5]);
      for(let j=1;j<=1+Math.floor((1+Math.cos(i*2.7))*t*1.14);j++) {
        const s=i%2 ? 1 : -1;
        b(u+s*j*.11,t+.057*j,.06+.027*Math.sin(j+i),.142,.129,.114,foliage[(i+j)%5]);
        if((i*3+j)%17===1) b(u+s*j*.11,t+.057*j,.139,.075,.066,.059,ivory);
      }
    }
  }

  function trellis(b) {
    for(let i=-2;i<=2;i++) for(const s of sides) {
      const x=i*.99;
      b(x,-.15,s*.8,.083,2.38,.083,oak);
      b(x,2.08,s*.8,.1,.112,.105,bark);
      b(x,2.11,0,.068,.071,2.04,oak);
      if(s>0 && i===0) continue;
      for(let j=0;j<12;j++) {
        const u=x+.083*Math.sin(j);
        b(u,.13+j*.17,s*.78,.209,.204,.174,foliage[(j+3+i)%5]);
        if(j%3===0) b(u-.14,.13+j*.17,s*.85,.187,.171,.194,foliage[(j+2-i)%5]);
      }
    }
    for(let k=-2;k<=2;k++) b(0,2.046,k*.4,4.32,.081,.072,0xbb9051);
    for(let i=0;i<16;i++) for(let j=0;j<7;j++) {
      const seed=i*7+j, r=Math.sin(seed*17.83);
      if(r<-.7 && j>0 && j<6) continue;
      const x=(i-7.5)*.274,z=(j-3)*.286;
      b(x,2.163+r*.078,z,.32,.173,.329,foliage[seed%5]);
      if(seed%8===1) b(x+.062,2.29+r*.078,z,.11,.105,.111,0xffcf44);
      if(seed%13===1 || seed%14===6) {
        b(x,1.89,z,.035,.28,.041,0x4f6628);
        b(x,1.524+r*.151,z,.107,.415-r*.151,.105,0x82a140);
        b(x+.018,1.47+r*.151,z,.124,.14,.12,0xa0b348);
        b(x,1.45+r*.151,z,.049,.043,.049,straw);
      }
    }
  }

  function beds(b) {
    b(0,-.045,0,3.8,.164,.86,0x785437);
    for(const s of sides) {
      b(0,0,s*.422,3.85,.158,.055,0x967447);
      for(let i=-4;i<=4;i++) {
        const x=i*.404+.031*s,z=s*.2,h=.065*Math.sin(i*8+s);
        b(x,.117,z,.172,.181+h,.175,0x5d8436);
        for(const t of sides) {
          b(x+.113*t,.19+h,z,.092,.146,.204,foliage[(i+6+t)%5]);
          b(x,.181+h,z+.123*t,.16,.096,.091,0x749744);
        }
        b(x,.224+h,z,.115,.118,.105,0xb4ca59);
      }
    }
  }

  function fence(b) {
    for(let i=-2;i<=2;i++) {
      b(i*.91,-.22,0,.096,1.186+.042*Math.sin(i*2),.093,wood);
      b(i*.91,.72,0,.108,.073,.105,straw);
      if(i<2) for(let j=1;j<5;j++) {
        const x=i*.91+j*.181,y=b.floor(x,0)-.025;
        b(x,y,0,.059,.79+.07*Math.sin(i+j)-y,.052,oak);
      }
    }
    for(const h of [.31,.68]) b(0,h,.067,3.86,.079,.086,0xab7b42);
  }

  function skiff(b) {
    // Open stepped hull. Raised end boards, mismatched gunwales and floor planks.
    for(let i=-8;i<=8;i++) {
      const x=i*.286,end=Math.max(0,Math.abs(i)-5),w=.748-.146*end,y=.072*end;
      b(x,-.157,0,.286,.216+y,w*2-.096,bark);
      b(x,.056+y,0,.279,.048,w*2-.11,i%3?oak:wood);
      for(const s of sides) {
        b(x,.022+y,w*s,.286,.308,.108,i%4?teal:0x396666);
        b(x,.329+y,w*s,.286,.053,.115,ivory);
        b(x,.381+y,w*s,.286,.077,.156,wood);
        if(i%3===0) b(x,.09+y,(w-.078)*s,.064,.283,.06,bark);
      }
      if(end>0) for(const s of sides) b(x-Math.sign(i)*.14,.074+y,(w+.05)*s,.072,.326,.176,teal);
      if(Math.abs(i)===8) b(x,.076+y,0,.286,.378,w*2,wood);
      if(Math.abs(i)===5 || i===0) b(x,.292,0,.28,.07,w*2,oak);
    }
    // Indigo canvas on stepped bamboo hoops, lattice creel, paddle and lamp.
    for(let i=-5;i<=5;i++) {
      const h=.467+.705*Math.sqrt(1-i*i/26);
      const low=.387+.705*Math.sqrt(Math.max(0,1-(Math.abs(i)+1)**2/26));
      b(-.72,low,i*.132,1.42,h-low,.133,0x365660);
      for(const x of [-1.38,-.72,-.06]) b(x,low,i*.132,.055,h-low+.033,.14,0x98aba1);
    }
    for(const x of [-1.37,-.07]) for(const s of sides) b(x,.11,.614*s,.054,.561,.061,oak);
    basket(b.at(.701,.104,-.16),false);
    b(.21,.45,.665,3.09,.067,.076,straw);
    b(1.865,.447,.665,.563,.086,.2,oak);
    b(1.67,.197,-.509,.075,1.376,.074,wood);
    b(1.46,1.45,-.509,.53,.054,.068,bark);
    b.bulb(1.25,1.105,-.51,.211,.309,.21);
    for(const y of [1.074,1.39]) b(1.25,y,-.51,.238,.065,.24,bark);
    // Bring both post positions into boat space and drape a short line to each.
    const {x,z,yaw,posts}=mooring;
    posts.forEach(([px,pz],i)=>{
      const u=(px-x)*Math.cos(yaw)-(pz-z)*Math.sin(yaw);
      const v=(px-x)*Math.sin(yaw)+(pz-z)*Math.cos(yaw);
      const bow=(2*i-1)*2.30;
      b(bow,.619,0,.083,.19,.083,wood);
      for(let k=0;k<=26;k++) {
        const t=k/26;
        b(bow+(u-bow)*t,.69-.061*t-.17*Math.sin(t*Math.PI),v*t,.053,.046,.056,
          k%3===0 ? 0xb2824c : straw);
      }
    });
  }

  function egret(b) {
    for(const s of sides) b(.066*s,0,s*.049,.026,.384,.026,iron);
    b(0,.331,0,.41,.215,.199,ivory);
    b(.026,.386,.013,.286,.168,.225,0xf7f5e8);
    b(.23,.37,0,.223,.082,.114,0xe0e0cf);
    b(-.179,.474,0,.095,.147,.091,ivory);
    b(-.12,.58,0,.09,.225,.084,ivory);
    b(-.178,.737,0,.132,.134,.089,ivory);
    b(-.243,.824,0,.184,.106,.107,0xfbf5df);
    b(-.29,.875,0,.026,.026,.113,0x2b3235);
    b(-.409,.841,0,.185,.042,.046,0xf1a63e);
    b(-.534,.849,0,.07,.021,.032,oak);
  }

  function piling(b) {
    b(0,-.18,0,.169,1.162,.165,bark);
    b(0,.98,0,.166,.052,.17,oak);
    for(const h of [.54,.606,.675]) b(0,h,0,.206,.055,.201,straw);
  }

  function duck(b,small=false) {
    const color=small ? 0xdbab51 : 0xe7dbc2;
    const d=small?.54:1;
    b(0,-.042,0,.48*d,.229*d,.235*d,color);
    b(.035*d,.041*d,0,.28*d,.122*d,.252*d,small ? oak : 0x966949);
    b(.26*d,.103*d,0,.111*d,.067*d,.133*d,dark);
    b(-.164*d,.14*d,0,.148*d,.193*d,.155*d,small ? straw : teal);
    b(-.192*d,.255*d,0,.026*d,.031*d,.171*d,iron);
    b(-.283*d,.21*d,0,.124*d,.042*d,.108*d,fruit[0]);
    for(const s of sides) for(let j=0;j<4;j++)
      b((j*.133-.052)*d,.012,s*(.154+j*.049)*d,.138*d,.009,.024*d,0xb2dcd1);
  }

  // One soft footprint per cluster. Both the turf shader and soil shading read
  // it, so the switch restores the original grass without reseeding the sample.
  function footfalls(grid,layers) {
    if(!layers.some(layer=>layer.spots.length)) return {};
    const w=(grid.x1-grid.x0)*3,h=(grid.z1-grid.z0)*3;
    const data=new Uint8Array(w*h*2);
    function stamp({x,z,r},channel) {
      const u=(x-grid.x0)*3-.5,v=(z-grid.z0)*3-.5,d=(r+(channel ? .16 : .47))*3;
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(h-1,v+d);j++)
        for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(w-1,u+d);i++) {
          const inner=channel ? 0 : r*2.1;
          const edge=Math.max(0,Math.hypot(u-i,v-j)-inner);
          const value=Math.max(0,1-edge/(d-inner)),k=(j*w+i)*2+channel;
          data[k]=Math.max(data[k],Math.round(255*value));
        }
    }
    const map=new THREE.DataTexture(data,w,h,THREE.RGFormat);
    map.magFilter=map.minFilter=THREE.LinearFilter;
    // Restamp only when density changes. The same GPU texture and blades survive
    // switches, and removing a group restores the grass under its old position.
    let previous=-1;
    function select(level) {
      if(level===previous) return;
      previous=level;
      data.fill(0);
      for(let i=0;i<=level;i++) {
        for(const p of layers[i].spots) stamp(p,0);
        for(const p of layers[i].feet) stamp(p,1);
      }
      map.needsUpdate=true;
    }
    return {map,select};
  }

  function lampMaterial(light,dusk) {
    const mat=new THREE.MeshLambertMaterial({vertexColors:true});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.wick={value:light};
      shader.uniforms.night=dusk;
      shader.vertexShader='varying vec3 propPosition;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n propPosition=position;');
      shader.fragmentShader='varying vec3 propPosition; uniform vec3 wick; uniform float night;\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 diff=propPosition-wick;
          float light=night*max(0.,1.-length(diff)*.46);
          outgoingLight+=light*vec3(1.,.52,.18)*diffuseColor.rgb/(.36+dot(diff,diff));
          if(distance(diffuseColor.rgb,vec3(1.,.761,.381))<.01)
            outgoingLight+=night*vec3(1.4,.75,.32);
          #include <opaque_fragment>`);
    };
    return mat;
  }

  function create({grid,opt,Batch,hash,material,blocked,lamps,trees,lowPlants,stoneAt,builtAt,obstacles,dusk},root) {
    const {id,roads,houses}=grid.pack, sculpt=opt.terrain==='sculpt';
    const groups=new Map(),layers=Array.from({length:2},()=>({spots:[],feet:[]}));
    const stats={groups:0,items:{},extra:{},active:0,boxes:0};
    const ground=(x,z)=>grid.ground(x,z,sculpt);
    const taken=[...obstacles,...lamps.map(l=>({x:l.baseX,z:l.baseZ,r:.49})),
      ...trees.map(t=>({x:t.x,z:t.z,r:.54*t.width}))];
    const paths=[];
    for(const road of roads) for(let j=1;j<road.points.length;j++) {
      const [x,z]=road.points[j-1], [a,b]=road.points[j], dx=a-x,dz=b-z;
      paths.push({x,z,dx,dz,d2:dx*dx+dz*dz||1,r:road.width*.5+.36});
    }
    function free(x,z,r) {
      if(taken.some(p=>(p.x-x)**2+(p.z-z)**2<(p.r+r)**2)) return false;
      for(const p of paths) {
        const u=x-p.x,v=z-p.z,t=Math.max(0,Math.min(1,(u*p.dx+v*p.dz)/p.d2));
        if((u-t*p.dx)**2+(v-t*p.dz)**2<(p.r+r)**2) return false;
      }
      return !houses.some(h=>h.door && Math.hypot(x-h.door.point[0],z-h.door.point[1])<h.door.width/2+.38+r);
    }
    function place(draw,x,z,angle,r,{water=false,variant,level=0,y=ground(x,z),onStone=false,clear=true}={}) {
      const i=grid.at(x,z);
      if(i<0 || !Number.isFinite(y) || (!onStone && grid.landAt(i)===water)) return false;
      const span=level===0 ? 32 : 48;
      const key=level+':'+Math.floor(x/span)+','+Math.floor(z/span);
      if(!groups.has(key)) groups.set(key,new Batch());
      const batch=groups.get(key);
      batch.level=level;
      batch.ground=ground;
      const soil=!water && !onStone && clear;
      batch.feet=soil ? layers[level].feet : null;
      draw(frame(batch,x,y,z,angle),variant);
      if(soil && draw!==fence && draw!==laundry) layers[level].spots.push({x,z,r});
      const counts=level ? stats.extra : stats.items;
      counts[draw.name]=(counts[draw.name]||0)+1;
      if(r>0) taken.push({x,z,r});
      return true;
    }
    const add=(draw,x,z,angle,r,water,variant)=>place(draw,x,z,angle,r,{water,variant});
    // Authored groups at the study viewpoints. Only their elevation follows the
    // terrain comparison. Bearings are in radians, clockwise from the +z axis.
    if(id==='mingyuewan') {
      add(stall,-279.56,4757.33,1.04,1.52);
      add(function vendorSeat(b){stool(b);cat(b.at(0,.42,0,-.38));},-278.98,4758.84,.53,.47);
      add(bicycle,-275.21,4756.78,-1.1,.92);
      add(vine,-280.65,4754.61,1.25,.4);
      add(tea,-186.68,4758.77,1.62,1);
      add(jar,-186.73,4763.52,1.62,.35);
      add(vine,-187.06,4764.5,1.62,.36);
      add(laundry,-209.29,4748.32,-.73,1.81);
      add(trellis,-205,4754.26,-.12,2.26);
      add(beds,-205.35,4756.27,-.12,2);
      add(beds,-205.53,4757.68,-.12,2);
      add(fence,-207.94,4756.18,1.46,2);
      add(jar,-208.82,4749.42,0,.39);
      add(function washing(b){basket(b,false);stool(b.at(.76,0,.052,-.2));},-210.85,4749.42,-.42,.82);
      add(duck,-304.87,4805.41,.12,.36,true);
      add(function ducklings(b){duck(b,true);duck(b.at(.36,0,-.38,.16),true);},-304.13,4805.69,-.18,.65,true);
    } else if(id==='jiangdong') {
      add(trellis,6211.15,-2267.48,.075,2.41);
      for(let j=0;j<3;j++) add(beds,6215.99+j*.1,-2265.51+1.32*j,.075,2);
      add(beds,6211.09,-2269.25,.075,1.96);
      add(fence,6208.51,-2267.9,1.64,2);
      add(fence,6211.34,-2262.58,.075,2);
      add(function harvest(b){
        crate(b,3);crate(b.at(.79,0,-.12,-.18));basket(b.at(-.63,0,.25),true);
        stool(b.at(.25,0,-.85,.23));
      },6211.64,-2265.53,.25,1.15);
      add(laundry,6192.36,-2456.75,-2.84,1.85,false,[0x9c5949,0x345e69,ivory,0x989c71]);
      add(firewood,6199.05,-2457.47,-2.885,.79);
      add(jar,6197.8,-2457.35,-2.88,.36);
      add(bicycle,6197.33,-2458.08,-2.49,.93);
      add(vine,6199.86,-2456.91,-2.88,.39);
      add(function sorting(b){
        stool(b,1.42,.625);crate(b.at(.31,.625,0),3);
        basket(b.at(-.37,.625,0),true);crate(b.at(.46,0,.608,.24));
        stool(b.at(-.48,0,.62,-.19));
      },6378.42,-2209.47,2.33,1.21);
      add(function helper(b){stool(b,.62,.35);cat(b.at(0,.35,0,.31),0x8d8c83);},6381.46,-2210.56,2.12,.49);
      add(fence,6376.63,-2212.48,-.45,2);
      add(laundry,6375.15,-2210.56,2.05,1.91);
    } else if(id==='southwest-shore') {
      add(skiff,mooring.x,mooring.z,mooring.yaw,2.65,true);
      add(function perch(b){piling(b);egret(b.at(0,1.032,0,-.94));},...mooring.posts[0],0,.36,true);
      add(piling,...mooring.posts[1],0,.19,true);
      add(duck,-3033.19,4239.48,-.62,.37,true);
      for(let i=0;i<3;i++) add(function chick(b){duck(b,true);},-3032.45+i*.54,4239.68+i*.33,-.42+i*.18,.26,true);
    }
    // Less frequent everyday objects away from the hand-set scenes. Keep the
    // whole footprint on dry, level ground outside door, road and wall buffers.
    for(const house of houses) {
      const {door,index,base}=house;
      if(!door || house.role!=='home' || hash(index,61)>.64) continue;
      const [a,b]=door.point, [nx,nz]=door.outward, angle=Math.atan2(nx,nz);
      const u=Math.cos(angle),v=Math.sin(angle);
      const choices=[jar,stool,firewood,crate,basket,bicycle];
      const pick=Math.floor(hash(index,86)*choices.length);
      const r=[.37,.32,.82,.43,.39,.94][pick];
      const sign=hash(index,21)>.5 ? 1 : -1;
      for(const side of [sign,-sign]) {
        const t=side*(door.width/2+.67+r);
        const x=a+u*t+v*.69,z=b-v*t+u*.69,y=ground(x,z);
        if(Math.abs(y-base)>.34 || !free(x,z,r)) continue;
        const ok=[-r,0,r].every(du=>[-.34,0,.34].every(dv=>{
          const p=x+u*du+v*dv,q=z-v*du+u*dv;
          return grid.landAt(grid.at(p,q)) && ground(p,q)===y && !blocked(p,q);
        }));
        if(!ok) continue;
        add(choices[pick],x,z,angle,r);
        break;
      }
    }
    stats.spread=XSNearviewNeighbours.populate({grid,ground,stoneAt,builtAt,hash,blocked,trees,lowPlants,
      free,place,kit:{jar,stool,basket,crate,laundry,beds,fence,tea}});
    const chunks=[];
    for(const batch of groups.values()) {
      const mesh=batch.add(root,batch.bulb ? lampMaterial(batch.bulb,dusk) : material);
      mesh.name='life'; mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.level=batch.level;
      stats.boxes+=batch.indices.length/36;
      chunks.push(mesh);
    }
    stats.groups=chunks.length;
    const tracks=footfalls(grid,layers);
    return {stats,wear:tracks.map,update(x,z,y,enabled,level){
      tracks.select?.(level);
      stats.density=enabled ? level : null;
      stats.active=0;
      for(const mesh of chunks) {
        const {center:c,radius}=mesh.geometry.boundingSphere;
        mesh.visible=!!enabled && mesh.userData.level<=level && Math.hypot(x-c.x,y-c.y,z-c.z)<radius+73;
        if(mesh.visible) stats.active++;
      }
    }};
  }
  return {create,views,mooring};
})();
