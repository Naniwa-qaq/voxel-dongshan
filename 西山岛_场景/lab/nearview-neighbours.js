/* Extra still lifes in the three near-view studies. All dimensions are metres.
   Local +z faces away from the wall. The original props have their own layer. */
window.XSNearviewNeighbours=(()=>{
  'use strict';
  const sides=[-1,1];
  const bark=0x65422d, wood=0x935d36, oak=0xb78149, cane=0xe1b25f, brass=0xc48a38;
  const cream=0xffeccb, linen=0xe4dfbd, ink=0x303d40, blue=0x335777, teal=0x367d76;
  const rust=0xba5035, red=0xe54126, clay=0xad5636, ochre=0xf49a28, water=0x568e94;
  const leaf=[0x397043,0x83a23d,0x607f34,0x9cb54c,0x355d39];
  const cobble=0x898578;
  const views={
    mingyuewan:{label:'茶桌',camera:{target:[-186.432,9.312,4758.83],distance:2.36,bearing:1.193,pitch:.46}},
    jiangdong:{label:'棋桌',camera:{target:[6197.36,5.42,-2459.825],distance:2.93,bearing:-2.174,pitch:.643}},
    'southwest-shore':{label:'晒网',camera:{target:[-3036.694,1.517,4230.327],distance:4.41,bearing:-.49,pitch:.201}}
  };

  function blossoms(b,tone=0xf6654e) {
    for(let i=0;i<5;i++) {
      const x=(i-2)*.092,z=.08*Math.cos(i*4),h=[.21,.29,.37,.2,.31][i];
      b(x,0,z,.031,h,.032,leaf[i]);
      b(x+.038,h*.44,z,.113,.079,.095,leaf[(i+1)%5]);
      b(x-.04,h*.66,z-.017,.116,.085,.124,leaf[(i+3)%5]);
      b(x,h,z,.115,.075,.093,tone);
      b(x,h+.043,z+.012,.074,.057,.102,i===1 ? cream : tone);
      b(x,h+.025,z+.06,.041,.038,.025,0xffce55);
    }
  }
  function pot(b,c=clay) {
    b(0,0,0,.28,.081,.28,bark);
    b(0,.08,0,.344,.19,.344,c);
    b(0,.267,0,.405,.061,.405,c);
    b(0,.326,0,.342,.009,.342,0x55442b);
  }
  function flowerpots(b,k=0) {
    pot(b,k%2 ? 0x486f67 : clay);
    blossoms(b.at(0,.333,0),[0xf95f52,0xffc025,0xdb5b8e,cream][k%4]);
  }
  function windowBox(b,k) {
    b(0,-.078,.224,1.46,.082,.49,wood);
    for(const s of sides) {
      b(s*.54,-.226,.115,.085,.164,.25,bark);
      b(s*.315,0,.254,.583,.17,.32,s===1 ? clay : 0x75523c);
      b(s*.315,.15,.254,.61,.055,.353,oak);
      blossoms(b.at(s*.315,.186,.254),s===1 ? [red,cream,0xe56588][k%3] : 0xffbc32);
    }
    for(let j=0;j<8;j++)
      b(.45+.083*Math.sin(j),.16-.094*j,.491,.141,.141,.141,leaf[j%5]);
  }

  // A clamp, a transverse pole and a few uneven pieces, with a folded edge
  // on both faces so they are also readable from the end of a lane.
  function cloth(b,w,h,c,border) {
    b(0,-h,0,w,h,.063,c);
    b(0,-h+.037,0,w,.033,.071,border);
    b(0,-h+.109,0,w,.014,.071,border);
    b(.404*w,-h-.017,.027,.08*w,h-.013,.032,c);
    for(const s of sides) b(s*w*.35,-.042,0,.036,.11,.085,oak);
    if(c===blue && h>.76) {
      for(let i=-1;i<=1;i++) for(let j=0;j<3;j++) {
        const x=i*.19, y=-.169-j*.238;
        b(x,y,0,.109,.028,.068,linen);
        b(x,y-.04,0,.028,.108,.068,linen);
        b(x,y-.006,0,.042,.041,.071,0x688c93);
      }
    }
  }
  function sillPole(b,k) {
    for(const s of sides) {
      b(.83*s,-.09,.225,.078,.11,.72,bark);
      b(.83*s,-.21,.065,.096,.14,.27,wood);
    }
    b(0,0,.507,2.08,.048,.046,cane);
    cloth(b.at(-.474,.043,.507),.708,.935,k%2?blue:linen,k%2?linen:teal);
    cloth(b.at(.159,.043,.507),.425,.612,k%3?rust:teal,cream);
    if(k%2) cloth(b.at(.584,.043,.507),.243,.485,cream,rust);
  }
  function garlic(b,k) {
    for(const s of sides) b(s*.44,-.075,.145,.062,.082,.43,wood);
    b(0,-.014,.293,1.071,.054,.051,oak);
    for(const s of sides) {
      const x=.233*s,n=s>0?4:6;
      b(x,-.18,.303,.039,.23,.045,cane);
      for(let i=0;i<n;i++) {
        const u=x+(i%2?.047:-.047),h=-.216-i*.092;
        b(x,h,.31,.069,.103,.082,0x9b894d);
        b(u,h-.006,.345,.126,.109,.123,(k+i)%2?0xecd3a7:cream);
        b(u,h-.028,.348,.084,.037,.084,0xb68e5e);
      }
      b(x,-.168,.31,.125,.042,.108,k%2?teal:rust);
    }
  }
  function wovenTrays(b) {
    b(0,-.046,.056,1.16,.075,.195,bark);
    for(const s of sides) {
      const size=s<0?.056:.068,x=.276*s,h=s<0?-.373:-.488;
      b(x,h,.17,.027,-h+.01,.028,cane);
      b(x,-.052,.111,.038,.04,.253,wood);
      for(let j=-4;j<=4;j++) {
        const w=2*Math.floor(Math.sqrt(21-j*j))+1;
        b(x,h+j*size,.23,w*size,size,.053,wood);
        if(Math.abs(j)<4) b(x,h+j*size,.259,(w-2)*size,size,.014,j%2?oak:cane);
      }
      for(const t of sides) b(x+.089*t,h-.135,.271,.028,.338,.024,0xb87939);
    }
  }
  function crocks(b,k=0) {
    for(const s of sides) {
      const jar=b.at(.195*s,0,.087*s,.1*s);
      const c=s>0 ? 0x4c695e:0x784229, h=s>0?.277:.396;
      jar(0,0,0,.255,.082,.255,bark);
      jar(0,.082,0,.335,h-.122,.335,c);
      jar(0,h-.04,0,.283,.076,.282,c);
      jar(0,h+.036,0,.214,.063,.212,wood);
      jar(0,h+.091,0,.255,.041,.257,s>0?linen:k%2?rust:blue);
      jar(0,h+.133,0,.192,.029,.192,0x786555);
      jar(0,h+.162,0,.068,.04,.068,bark);
      jar(.086,.136,.169,.046,.067,.008,0xc5ab7d);
    }
  }
  function boots(b,k=0) {
    for(const s of sides) {
      const shoe=b.at(.114*s,0,.046*s,s*.16-.066);
      const c=k%2 ? 0x386359:0x344b60;
      shoe(0,0,.058,.153,.037,.286,ink);
      shoe(0,.037,.058,.147,.074,.277,c);
      shoe(0,.11,-.009,.152,.194,.167,c);
      shoe(0,.298,-.009,.166,.034,.181,k%2?cane:rust);
      shoe(0,.332,-.009,.119,.006,.128,0x292927);
      shoe(.046,.035,.197,.044,.029,.014,0x917041);
    }
  }
  function lantern(b) {
    b(0,0,0,.04,.265,.04,bark);
    b(0,-.051,0,.252,.073,.25,bark);
    b(0,-.503,0,.365,.454,.373,0xc83022);
    b(0,-.444,0,.453,.342,.455,0xe23f21);
    for(const y of [-.509,-.095]) b(0,y,0,.369,.045,.383,0xf2a23a);
    for(const y of [-.362,-.214]) b(0,y,0,.461,.019,.464,0xae361c);
    // This is the only lantern in its extra-detail batch. Keep its warm
    // shading independent of lamps that belong to the previous density.
    b.bulb(0,-.311,0,.095,.063,.471);
    b(0,-.311,0,.471,.063,.095,0xffe2a6);
    for(const s of sides) {
      b(0,-.361,s*.235,.046,.16,.012,brass);
      b(s*.235,-.361,0,.012,.16,.046,brass);
    }
    b(0,-.568,0,.252,.068,.252,bark);
    b(0,-.655,0,.045,.092,.045,brass);
    b(0,-.777,0,.079,.149,.079,red);
  }
  function streetLamp(b) {
    b(0,-.3,.061,.134,.503,.25,bark);
    b(0,.12,.56,.113,.102,1.27,wood);
    b(0,-.053,.209,.11,.182,.354,bark);
    b(0,.033,.393,.105,.091,.24,wood);
    lantern(b.at(0,-.079,.979));
  }
  function drapedRail(b) {
    for(const [x,w,c,h] of [[-.279,.528,teal,.72],[.28,.393,cream,.483]]) {
      b(x,0,0,w,.035,.179,c);
      for(const s of sides) {
        const d=s<0?h*.55:h;
        b(x,-d,.085*s,w,d,.031,c);
        b(x,-d+.067,.085*s,w,.033,.039,c===cream?blue:linen);
      }
    }
  }

  function bucket(b,c=teal) {
    b(0,0,0,.29,.067,.29,ink);
    b(0,.06,0,.338,.257,.338,c);
    b(0,.308,0,.37,.037,.37,cream);
    b(0,.345,0,.314,.008,.314,water);
    for(const s of sides) b(s*.178,.264,0,.02,.255,.024,ink);
    b(0,.512,0,.37,.021,.023,ink);
    b(0,.497,0,.137,.047,.047,oak);
  }
  function washTub(b) {
    b(0,0,0,.56,.085,.43,bark);
    b(0,.083,0,.62,.15,.483,oak);
    b(0,.112,0,.631,.043,.502,ink);
    b(0,.233,0,.554,.011,.424,water);
    for(const s of sides) {
      b(0,.232,s*.225,.63,.078,.041,wood);
      b(s*.292,.232,0,.048,.078,.43,wood);
    }
    b(.12,.246,.149,.231,.077,.273,blue);
    b(.12,.097,.279,.231,.224,.04,blue);
    b(.12,.129,.281,.231,.032,.046,cream);
    b(.12,.236,-.051,.19,.067,.156,linen);
    b(-.167,.243,.03,.127,.013,.052,0xbcdfd3);
  }
  function pump(b) {
    // The outlet overhangs a shallow wooden tub. The folded indigo cloth
    // falls over its rim, just short of the stone paving.
    for(let i=0;i<3;i++) b((i-1)*.465,-.04,0,.448,.118,.97,i===0?0x928e80:cobble);
    b(-.377,.078,-.23,.343,.216,.34,0x77766a);
    b(-.377,.294,-.23,.25,.083,.25,ink);
    b(-.377,.373,-.23,.167,.61,.171,0x296459);
    for(const y of [.44,.916,1.018]) b(-.377,y,-.23,.216,.057,.222,0x38816c);
    b(-.377,.971,-.23,.149,.175,.157,teal);
    b(-.377,1.13,-.23,.051,.215,.051,ink);
    b(-.475,1.283,-.23,.385,.07,.076,teal);
    for(let j=0;j<5;j++) b(-.65-j*.05,1.265-j*.058,-.23,.072,.092,.076,teal);
    b(-.875,1.007,-.23,.149,.067,.086,ink);
    b(-.19,.825,-.23,.44,.087,.11,teal);
    b(.019,.756,-.23,.108,.155,.118,teal);
    washTub(b.at(.168,.078,-.059,.084));
    bucket(b.at(-.429,.078,.231,.26),0xbb3f2f);
    b(.405,.079,.338,.349,.059,.155,linen);
    b(.421,.14,.337,.142,.05,.108,0xffd482);
  }
  function broom(b) {
    for(let i=0;i<6;i++) b(0,.251+i*.185,.133-.043*i,.051,.2,.066,oak);
    b(0,.247,.129,.188,.132,.139,cane);
    b(0,.247,.129,.197,.053,.15,rust);
    for(let j=-2;j<=2;j++) b(j*.058,0,.168,.055,.218+(2-Math.abs(j))*.04,.179,j%2?oak:cane);
    bucket(b.at(.352,0,.253,.213),0x648685);
  }

  function groceries(b) {
    // Market greens in the front basket, a parcel on the rear rack.
    for(const s of sides) {
      b(.594+s*.049,.928,s*.057,.062,.157,.066,linen);
      for(let j=0;j<3;j++)
        b(.594+s*(.055+.036*j),1.057+j*.066,s*(.064+.029*j),.082,.094,.084,leaf[j+1+s]);
    }
    b(.59,.929,-.038,.106,.114,.117,ochre);
    b(-.509,.709,0,.353,.145,.311,0xd3a56a);
    b(-.509,.816,0,.368,.042,.32,0xc0864e);
    for(const s of sides) b(-.509+s*.092,.693,0,.025,.173,.329,0x546761);
    b(-.509,.858,0,.345,.013,.025,linen);
  }
  function thermos(b) {
    b(0,0,0,.187,.041,.187,ink);
    b(0,.038,0,.181,.346,.182,0xc53628);
    for(const y of [.092,.316]) b(0,y,0,.19,.017,.191,cream);
    b(0,.381,0,.15,.053,.15,brass);
    b(0,.431,0,.103,.078,.106,linen);
    b(.135,.172,0,.032,.182,.059,bark);
    for(const y of [.156,.338]) b(.111,y,0,.08,.033,.06,bark);
    for(const s of sides) b(0,.19,s*.094,.054,.069,.018,0xffce5d);
  }
  function mug(b,c) {
    b(0,0,0,.118,.126,.119,c);
    b(0,.114,0,.128,.022,.128,blue);
    b(0,.136,0,.099,.005,.099,0xaa6a31);
    for(const y of [.029,.094]) b(.077,y,0,.051,.016,.03,c);
    b(.098,.039,0,.017,.067,.03,c);
    b(.018,.141,-.024,.049,.004,.009,0xe5b679);
    b(-.017,.141,.029,.031,.004,.012,0x79502a);
  }
  function sunhat(b) {
    for(let j=-3;j<=3;j++) {
      const w=[.55,.52,.43,.27][Math.abs(j)];
      b(0,0,.076*j,w,.038,.076,cane);
    }
    b(0,.038,0,.331,.054,.331,oak);
    b(0,.092,0,.304,.097,.304,cane);
    b(0,.187,0,.218,.053,.216,0xf3c574);
    b(0,.076,0,.338,.038,.338,rust);
  }
  function teaBreak(b) {
    // Set on top of the old tea table and on its pulled-out stool.
    thermos(b.at(.573,.59,-.035,.15));
    sunhat(b.at(.58,.42,.55,.16));
    b(.352,.594,.025,.178,.016,.202,linen);
    for(let j=0;j<4;j++) b(.345,.611,j*.027-.03,.102,.003,.009,0x687774);
    // A rinsed saucer beside the pot. The spring harvest is still on the tree.
    const dish=b.at(-.631,.59,.041,.117);
    dish(0,0,0,.175,.014,.17,cream);
    dish(0,.014,0,.201,.012,.202,blue);
    dish(0,.026,0,.182,.007,.182,linen);
    b(-.15,.846,0,.037,.008,.038,clay);
    for(const x of [-.409,.133]) {
      b(x-.012,.719,.042,.035,.004,.009,0xebc683);
      b(x+.012,.72,.066,.014,.002,.013,0x5d6131);
    }
    // A tea towel tucked into the apron of the bench.
    cloth(b.at(-.392,.589,.182),.217,.276,blue,cream);
  }
  // A folding board with a river, two palaces and a partially played position.
  // A few captured discs are stacked by the cups instead of filling every row.
  function chessboard(b) {
    b(0,0,0,.635,.042,.704,0x874624);
    for(const s of sides) b(0,.042,.175*s,.624,.014,.348,0xe4af62);
    for(let i=-4;i<=4;i++) for(const s of sides) {
      b(i*.066,.056,s*.165,.006,.004,.268,bark);
      if(Math.abs(i)===4) b(i*.066,.056,s*.0165,.006,.004,.033,bark);
    }
    for(let i=0;i<10;i++) b(0,.056,(i-4.5)*.066,.534,.004,.006,bark);
    for(const s of sides) for(const t of sides) {
      const line=b.at(0,.056,s*.231,t*Math.PI/4);
      line(0,0,0,.186,.004,.006,bark);
    }
    function disc(x,y,z,c) {
      b(x,y,z,.047,.023,.058,0x9e632e);
      b(x,y,z,.058,.023,.047,0x9e632e);
      b(x,y+.023,z,.05,.008,.05,0xf6ce89);
      b(x,y+.031,z,.035,.005,.025,c);
      b(x,y+.031,z,.018,.005,.037,c);
    }
    for(const [s,pieces] of [
      [-1,[[0,0],[-1,0],[2,0],[1,2],[-4,1],[-2,3],[3,2],[4,4],[0,5],[-2,6]]],
      [1,[[0,0],[1,0],[-2,0],[-3,2],[0,2],[2,3],[4,3],[1,5],[-4,4],[3,6]]]
    ]) {
      const c=s<0?ink:0xb8291b;
      for(const [i,j] of pieces) disc(i*.066,.06,(4.5-j)*.066*s,c);
      for(let j=0;j<3;j++) disc(.418*s,j*.036,.246*s,c);
      for(let j=0;j<2;j++) disc(.387*s,j*.036,.151*s,c);
      disc(.462*s,0,.109*s,c);
    }
  }
  function sieve(b) {
    b(0,0,0,.72,.063,.61,oak);
    b(0,.062,0,.658,.018,.538,0x557039);
    for(const s of sides) {
      b(0,.039,s*.304,.736,.074,.035,cane);
      b(s*.35,.039,0,.036,.074,.576,cane);
    }
    for(let j=0;j<4;j++) for(let i=0;i<5;i++) {
      const q=i+j*7;
      if(q%11===2) continue;
      b((i-2)*.119+.013*Math.sin(q),.075,(j-1.5)*.122+.01*Math.cos(q),.104,
        .016+.009*Math.cos(q),.048,leaf[q%5]);
    }
  }
  function tools(b) {
    b(.131,0,0,.263,.42,.282,bark);
    for(let j=0;j<5;j++) {
      const h=.429+j*.145;
      b(.081-.036*j,h-.034,0,.055,.175,.063,oak);
      b(.163+.056*j,h-.034,.017,.06,.185,.057,cane);
    }
    b(.408,1.129,.012,.283,.199,.081,0x566058);
    b(.131,.088,0,.282,.045,.296,ink);
    b(.131,.37,0,.282,.045,.296,ink);
    b(-.32,0,.152,.34,.334,.394,teal);
    b(-.32,.334,.152,.369,.043,.425,0x4a9480);
    for(const s of sides) b(-.32,.36,.152+s*.158,.044,.161,.041,teal);
    b(-.32,.512,.152,.073,.053,.36,teal);
    for(let j=0;j<5;j++) b(-.514-.057*j,.123+.057*j,.16,.109,.109,.106,teal);
    b(-.779,.386,.16,.098,.143,.151,brass);
  }
  function poleBundle(b) {
    for(let i=0;i<6;i++) {
      const z=(i%3-1)*.093,y=i<3 ? 0:.089,x=.127*Math.sin(i*3);
      b(x,y,z,2.392,.086,.083,i%2?oak:cane);
      for(let j=-2;j<=2;j++) b(x+j*.471,y,z,.034,.093,.09,0x988148);
    }
    for(const s of sides) b(.611*s,0,0,.071,.202,.302,bark);
  }

  function netRack(b) {
    for(const s of sides) {
      b(s*1.32,-.123,0,.102,2.127,.104,wood);
      for(const y of [.04,1.61,1.685]) b(s*1.32,y,0,.135,.056,.148,cane);
    }
    b(0,1.735,0,2.93,.069,.077,oak);
    // The sagging lower edge is picked out by sinkers, the head rope by corks.
    for(let i=-8;i<=8;i++) {
      const x=i*.146,drop=.43+.257*i*i/64+.089*Math.cos(i*.8);
      b(x,drop,.047,.018,1.742-drop,.019,0x4b645c);
      b(x,drop,.047,.149,.029,.038,0x405453);
      if(i%2===0) {
        b(x,drop-.039,.047,.057,.074,.071,ink);
        b(x,1.603,.047,.126,.119,.131,i%4?0xea6528:linen);
      }
    }
    for(let j=0;j<8;j++) {
      const w=j===0?1.57:j===1?2.083:2.372;
      b(0,.633+j*.146,.048,w,.016,.018,0x688076);
    }
    cloth(b.at(.87,1.779,.105),.367,.693,0x326082,cream);
  }
  function creel(b,cover=false) {
    for(let i=0;i<7;i++) {
      const w=[.41,.51,.59,.6,.56,.47,.36][i];
      b(0,.084*i,0,w,.085,w,i%2?oak:0xdba95e);
      if(i===3||i===5) b(0,.084*i,0,w+.019,.03,w+.019,wood);
      for(const s of sides) for(let j=-1;j<2;j++) {
        const x=(j+(i%2?.15:-.15))*w*.308;
        const reed=i%2 ? 0xc8924f : 0xbc843f;
        b(x,.084*i+.019,s*w*.5,.047,.061,.014,reed);
        b(s*w*.5,.084*i+.019,x,.014,.061,.047,reed);
      }
    }
    b(0,.587,0,.264,.011,.264,0x513e2c);
    if(cover) {
      b(0,.598,0,.33,.041,.335,0x835533);
      for(let j=-2;j<=2;j++) b(.056*j,.638,0,.051,.02,.28,oak);
      b(0,.651,0,.061,.037,.075,ink);
    }
    for(const s of sides) {
      b(s*.222,.358,0,.041,.334,.049,wood);
      b(s*.219,.664,0,.073,.062,.075,oak);
      b(s*.222,.69,0,.045,.042,.044,wood);
      for(const h of [.449,.49]) b(s*.225,h,0,.058,.027,.064,teal);
    }
    b(0,.714,0,.486,.045,.055,cane);
    b(0,.708,0,.202,.061,.072,0xae7542);
  }
  function coil(b) {
    for(let j=0;j<4;j++) for(const s of sides) {
      const r=.052*(4-j*.218),h=j*.034,c=[oak,cane,0xbd8744,0xe3bc74][j];
      b(r*s,h,0,.05,.035,.222,c);
      b(0,h,r*s,.22,.035,.051,c);
      for(const t of sides) {
        b((r-.039)*s,h,.13*t,.087,.035,.077,c);
        b(.13*t,h,(r-.039)*s,.065,.035,.088,c);
      }
    }
    for(let i=0;i<6;i++) b(.204+i*.081,0,.118+.058*Math.sin(i*1.16),.103,.04,.067,cane);
    for(const s of sides) b(-.012,0,s*.188,.049,.146,.119,teal);
  }
  function floats(b) {
    for(let i=0;i<4;i++) {
      const x=i*.47, z=.115*Math.sin(i*.86),h=.014+.028*Math.cos(i);
      b(x,-.07,z,.149,.158+h,.151,i%2 ? cream : 0xf2692d);
      b(x,.035,z,.157,.027,.159,i%2 ? teal : linen);
      if(i!==3) b(x+.231,.001,z,.472,.023,.022,0x567875);
      b(x+.034,.014,z-.136,.246,.009,.023,0xb6dad0);
    }
  }
  function lilies(b,k=0) {
    for(let j=0;j<9;j++) {
      const x=.226*(j-4),z=.393*Math.sin(j*8+k),w=.21+.066*Math.sin(j);
      const c=[0x618c59,0x739951,0x53895d,0x95a943][j%4];
      b(x,.018,z,w,.024,w*.73,c);
      b(x-.015,.019,z-w*.42,w*.64,.023,w*.19,c);
    }
  }
  function log(b) {
    b(0,-.051,0,1.911,.409,.423,bark);
    b(.013,.34,.024,1.881,.098,.293,0x674631);
    for(const s of sides) {
      b(.96*s,.013,0,.032,.303,.337,oak);
      b(.979*s,.059,0,.021,.213,.238,0x936139);
      b(.996*s,.104,0,.023,.123,.135,cane);
      b(.36*s,.422,0,.153,.23,.141,bark);
      b(.36*s,.651,0,.14,.017,.127,oak);
    }
    for(let i=0;i<8;i++) b(-.617+.146*i,.417,.087*Math.sin(i),.183,.086,.201,leaf[i%5]);
  }
  function mushrooms(b,k=0) {
    for(const [x,z,h] of [[-.121,.038,.129],[.011,-.081,.065],[.072,.048,.083],[.317,-.025,.045]]) {
      const s=b.floor(x,z),w=.058+h*.993;
      b(x,s,z,.036+h*.18,h,.041+h*.14,linen);
      b(x,h+s,z,w,.012+w*.25,w*.94,k?0xb07639:0xa94e2f);
      b(x,h+s+.011+w*.25,z,w*.63,.013+h*.144,w*.58,k?0xe8a150:0xd77932);
    }
  }
  function trailingLeaves(b,k) {
    for(let j=-3;j<=3;j++) {
      const n=3+Math.floor(4.5+4*Math.sin(j*2.381+k));
      b(.137*j,-.015,.034,.186,.121,.391,leaf[(j+3)%5]);
      for(let i=0;i<n;i++) {
        const x=j*.138+.046*Math.sin(i+j);
        b(x,-.097-i*.13,.247,.155,.166,.143,leaf[(i+j+3)%5]);
        if((3*i+j+k)%11===2) b(x-.056,-.075-i*.13,.329,.082,.084,.065,linen);
      }
    }
  }

  function populate({grid,ground,stoneAt,builtAt,hash,blocked,trees,lowPlants,free,place,occupiedByActivity,kit,authoredOnly=false}) {
    const {id,houses}=grid.pack;
    const spread={homes:0,woods:0};
    const add=(draw,x,z,a,r,variant,opt)=>place(draw,x,z,a,r,{level:1,variant,...opt});
    const afloat=(draw,x,z,a,r,k)=>add(draw,x,z,a,r,k,{water:true});
    const onTop=(draw,x,z,a)=>add(draw,x,z,a,0,undefined,{clear:false});
    const special=new Set();
    function front(house) {
      const {door,base}=house,[x,z]=door.point;
      const a=Math.atan2(...door.outward),c=Math.cos(a),s=Math.sin(a);
      const point=(u,v)=>[x+c*u+s*v,z-s*u+c*v];
      function mount(draw,u,y,k=0) {
        const [px,pz]=point(u,0);
        return add(draw,px,pz,a,0,k,{y:base+y,clear:false});
      }
      return {point,mount,a};
    }
    function facade(index) {
      special.add(index);
      const house=houses.find(h=>h.index===index);
      return house?.door ? front(house).mount : ()=>false;
    }
    function restStop(b,k=0) {
      kit.stool(b,1.312,.47);
      if(k%3!==1) thermos(b.at(-.458,.47,-.021));
      mug(b.at(-.16,.47,.015),k%2?0xaacac2:cream);
      if(k%3===2) {
        b(.306,.47,-.016,.394,.05,.315,blue);
        cloth(b.at(.306,.509,.161),.394,.34,blue,cream);
        mug(b.at(.338,.52,-.044,-.36),cream);
      } else sunhat(b.at(.375,.47,.018,.11));
    }
    function chessTable(b) {
      // Mismatched seats, one pushed part way under the table.
      kit.stool(b.at(-.094,0,-.719,-.13),.61,.421);
      kit.stool(b.at(.132,0,.924,.285),.502,.388);
      for(const s of sides) {
        for(const t of sides) {
          b(s*.439,0,t*.323,.094,.69,.094,bark);
          b(s*.439,0,t*.323,.101,.06,.101,ink);
        }
        b(0,.503,s*.323,.911,.128,.074,wood);
        b(s*.439,.16,0,.065,.073,.649,wood);
      }
      b(0,.162,0,.856,.072,.055,bark);
      for(let i=-2;i<=2;i++) b(0,.628,i*.171,1.093,.063,.169,i%2?0xa06b41:0x976039);
      chessboard(b.at(0,.691,0,.036));
      mug(b.at(-.42,.691,.23,-.51),cream);
      mug(b.at(.413,.691,-.279,2.369),0x94c3bb);
      thermos(b.at(-.597,0,-.723,.442));
    }
    function dryingTea(b) {
      kit.stool(b,.79,.41);
      sieve(b.at(0,.41,0,.043));
    }

    if(id==='mingyuewan') {
      onTop(groceries,-275.21,4756.78,-1.1);
      add(flowerpots,-275.49,4755.638,-1.43,.38,0);
      add(broom,-280.665,4750.681,1.645,.517);
      add(pump,-275.015,4747.39,-1.294,.876);
      const corner=facade(82);
      corner(streetLamp,-.507,3.071);
      const side=facade(72);
      side(sillPole,-2.707,4.23,1);
      onTop(teaBreak,-186.68,4758.77,1.62);
      add(flowerpots,-186.807,4757.594,1.63,.338,1);
      const teaHouse=facade(28);
      teaHouse(windowBox,1.085,3.897,0);

      add(pump,-212.537,4750.052,-.18,.948);
      // The pump already has a pail on its stone slab.
      add(broom,-214.59,4705.423,.048,.504);

      // A length of washed cotton folded over the near handrail, halfway
      // between two stone posts. Use the actual deck, not the stream bed.
      const deck=stoneAt(-305.9,4801.74);
      if(Number.isFinite(deck)) add(drapedRail,-305.958,4802.431,.3,0,0,
        {y:deck-.04+.714,onStone:true,clear:false});
      add(creel,-306.493,4804.709,-.383,.447);
      add(netRack,-298.704,4805.632,-.58,1.445);
      add(trailingLeaves,-306.076,4806.44,Math.PI/2,0,1,{clear:false});
      add(trailingLeaves,-300.897,4805.938,0,0,3,{clear:false});
      add(trailingLeaves,-299.928,4807.853,-Math.PI/2,0,5,{clear:false});
      afloat(lilies,-303.143,4807.172,1.276,1.065,3);
    } else if(id==='jiangdong') {
      const farm=facade(180);
      farm(streetLamp,-.784,2.535);
      add(flowerpots,6380.964,-2208.806,2.256,.342,0);
      add(pump,6381.549,-2205.188,1.81,.963);

      const lane=facade(94);
      lane(sillPole,2.336,3.98,3);
      add(chessTable,6197.358,-2459.825,-2.935,1.178);
      onTop(groceries,6197.33,-2458.08,-2.49);
      const eaves=facade(38);
      eaves(sillPole,2.451,4.125,1);
      add(tools,6213.581,-2265.633,-.417,.78);
      add(kit.fence,6210.53,-2273.008,.071,1.978);
      add(kit.beds,6210.864,-2271.592,.071,1.971);
    } else if(id==='southwest-shore') {
      add(netRack,-3036.616,4229.061,-1.369,1.467);
      add(creel,-3036.493,4230.838,-.533,.414,true);
      add(coil,-3037.385,4231.345,-.106,.514);
      afloat(floats,-3040.39,4233.042,-1.086,1.623);
      afloat(lilies,-3031.082,4237.113,-.418,1.263,1);
      add(log,-3024.819,4213.092,-1.42,1.06);
      add(mushrooms,-3025.265,4212.591,-1.237,.189,1,{clear:false});
      add(mushrooms,-3025.417,4211.416,.741,.201,0,{clear:false});
      add(restStop,-3023.016,4211.181,-1.892,.75,2);
      add(log,-3017.023,4219.384,-1.432,1.002);
      add(mushrooms,-3017.632,4219.425,-.612,.241,0,{clear:false});
    }


    if(authoredOnly)return;
    // Fill the spaces between landmarks too. Reject garden obstacles, low
    // bushes, road edges and steps across the entire proposed footprint.
    function room(x,z,a,w,d) {
      const r=Math.hypot(w,d);
      if(!free(x,z,r) || lowPlants.some(p=>(x-p.x)**2+(z-p.z)**2<(r+p.r)**2)) return false;
      const c=Math.cos(a),s=Math.sin(a),y=ground(x,z);
      for(const u of [-w,0,w]) for(const v of [-d,0,d]) {
        const px=x+c*u+s*v,pz=z-s*u+c*v,i=grid.at(px,pz);
        if(i<0 || !grid.landAt(i) || ground(px,pz)!==y || blocked(px,pz) ||
          builtAt(px,pz) || stoneAt(px,pz)!==undefined)
          return false;
      }
      return true;
    }
    // One quiet activity per household at most. Vary the choice with available
    // space and village use. Nearby handcrafted and base-layer groups count too.
    const props=[
      [flowerpots,.32,.28],[washTub,.36,.277],[dryingTea,.409,.33],
      [boots,.38,.31],[kit.jar,.31,.31],[crocks,.52,.36],[broom,.596,.463]
    ];
    const gardens=[[tools,.82,.34],[kit.laundry,1.88,.2],[kit.beds,1.96,.53]];
    for(const h of houses) {
      if(!h.door || h.role!=='home' || special.has(h.index)) continue;
      if(hash(h.index,2348)>.61 || occupiedByActivity(...h.door.point,4.2))continue;
      const {a,point,mount}=front(h),index=h.index;
      const k=Math.floor(hash(index,402)*12);
      const sign=hash(index,234)>.5 ? 1 : -1;
      let count=0;
      const {floorHeight}=XSMingyuewanFacades.section(h);
      // Verify there is a supporting wall under both ends of each bracket.
      if(hash(index,213)<.36) {
        const upper=h.floors>1;
        const draw=upper ? [windowBox,sillPole,wovenTrays][k%3] : (k%2?garlic:wovenTrays);
        if(occupiedByActivity(...h.door.point,3,draw.name))continue;
        const w=draw===sillPole ? .85 : .56;
        const y=upper ? floorHeight+(draw===windowBox?.906:1.104) : 2.4;
        for(const u of [sign*2.12,-sign*2.12,...(upper?[0]:[])]) {
          if(![-w,-w/2,0,w/2,w].every(t=>builtAt(...point(u+t,-.055),h) &&
            !builtAt(...point(u+t,.08)) && !builtAt(...point(u+t,.54)))) continue;
          if(mount(draw,u,y,k)) count++;
          break;
        }
      }
      const palette=id==='jiangdong' && k%3===1 ? gardens : props;
      const [draw,w,d]=palette[Math.floor(hash(index,115)*palette.length)];
      if(!count)for(const side of [sign,-sign]) {
        const u=side*(h.door.width/2+w+.51+hash(index,116));
        const [x,z]=point(u,d+.53+hash(index,118)*.78);
        if(Math.abs(ground(x,z)-h.base)>.36 || !room(x,z,a,w,d) ||
           occupiedByActivity(x,z,4.3,draw.name))continue;
        const variant=draw===kit.laundry ? [0x91a7ab,cream,0x949887,blue] : k;
        if(add(draw,x,z,a,Math.hypot(w,d),variant)){count++;break}
      }
      if(count)spread.homes++;
    }
    // Fallen wood is a sparse understorey feature. A fruit-tree instance alone
    // supplies no evidence for a work yard or harvest equipment.
    const patches=[];
    for(const {x,z,kind} of trees) {
      if(kind==='fruit'||kind.startsWith('loquat')||grid.pack.id!=='southwest-shore')continue;
      const seed=hash(x,z,327);
      if(seed>.09||patches.some(p=>(p.x-x)**2+(p.z-z)**2<72))continue;
      const [draw,w,d]=seed<.026?[log,1.022,.246]:[mushrooms,.431,.186];
      const a=hash(x,z,243)*6.283,px=x+1.58*Math.sin(a),pz=z+1.58*Math.cos(a);
      if(!room(px,pz,a,w,d))continue;
      add(draw,px,pz,a,Math.hypot(w,d),Math.floor(hash(x,z,376)*6),{clear:draw!==mushrooms});
      patches.push({x,z});spread.woods++;
    }
    return spread;
  }
  return {populate,views};
})();
