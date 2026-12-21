"use strict";
const $ = id=>document.getElementById(id);
const apiBase=document.querySelector('meta[name="api-base"]')?.content||"";
const nativeApp=window.Capacitor?.isNativePlatform?.() || ["file:","capacitor:"].includes(location.protocol);
function apiURL(route){
  if(nativeApp && !apiBase.startsWith("https://"))throw new Error("offline");
  return apiBase+"/api/"+route;
}
const esc = value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const paths = {
  menu:"M3 5h18M3 12h18M3 19h18",
  globe:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20Z",
  search:"M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6",
  bookmark:"M5 4q0-2 2-2h10q2 0 2 2v18l-7-5-7 5Z",
  grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  news:"M5 5H2v14a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V3H6v16a2 2 0 0 1-2 2m6-14h8m-8 5h8m-8 5h5",
  exam:"m2 9 10-5 10 5-10 5Zm4 2v6q6 5 12 0v-6m4-2v7",
  leaf:"M12 21v-6Q12 8 21 7q1 9-9 9ZM12 14Q2 14 3 5q9 0 9 9ZM8 21h8",
  pension:"M13 11 8 6c-3-4 3-6 5-3 3-3 8-1 5 3ZM2 14h4v7H2zM6 15l3-2h5a2 2 0 0 1 0 4h-3m5-1 4-2q4 0 1 3l-6 4H9l-3-1",
  list:"M9 4H6q-2 0-2 2v14q0 2 2 2h12q2 0 2-2V6q0-2-2-2h-3M9 2h6v4H9zm-1 12 3 3 5-6",
  tools:"m13 6 4-4a6 6 0 0 0-7 8L3 17q-3 3 0 5 2 1 4-1l7-7a6 6 0 0 0 8-7l-4 4z",
  book:"M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v15",
  bot:"M5 6h14q3 0 3 3v8q0 3-3 3H5q-3 0-3-3V9q0-3 3-3Zm7 0V2m-1 0h2M8 11v2m8-2v2m-6 3h4M1 12v3m22-3v3",
  close:"m6 6 12 12M18 6 6 18",trash:"M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  image:"M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2Zm-2 14 6-6 6 6 4-4 4 4M15 8a1.5 1.5 0 1 1 0 .1Z",
  send:"M2 3l20 9-20 9 4-9Zm4 9h15",arrow:"M3 12h18m-7-7 7 7-7 7",
  refresh:"M21 10a9 9 0 0 0-16-4L3 9m0-6v6h6m-6 5a9 9 0 0 0 16 4l2-3m0 6v-6h-6",
  open:"M14 3h7v7M21 3 10 14m0-10H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5",
  pin:"M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  bank:"M2 9h20L12 3Zm3 3v6m4-6v6m6-6v6m4-6v6M2 21h20",
  spark:"M10 4q0 8 8 9-8 1-8 9-1-8-8-9 7-1 8-9Zm9-3v6m-3-3h6",
  filter:"M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zm6 10h4v4h-4z",
  lock:"M6 10h12q2 0 2 2v8q0 2-2 2H6q-2 0-2-2v-8q0-2 2-2Zm1 0V7a5 5 0 0 1 10 0v3m-5 5v2",
  print:"M6 9V3h12v6M6 18H2V9h20v9h-4M6 15h12v7H6zm12-3h1",
  download:"M12 3v12m-5-5 5 5 5-5M3 15v6h18v-6",upload:"M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6",
  up:"M12 21V3m-7 7 7-7 7 7",down:"M12 3v18m-7-7 7 7 7-7",
  crop:"M6 2v16h16M2 6h16v16",pdf:"M5 2h9l5 5v15H5zM14 2v6h5M8 13h8m-8 4h6",
  check:"m4 12 5 5L20 6",clock:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2"
};
const icon=name=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
document.querySelectorAll("[data-icon]").forEach(e=>e.innerHTML=icon(e.dataset.icon));
const read=(key,def)=>{try{return JSON.parse(localStorage.getItem("ys:"+key))??def}catch{return def}};
const put=(key,value)=>{try{localStorage.setItem("ys:"+key,JSON.stringify(value));return true}catch{return false}};
let lang=read("lang","en");
if(!["en","hi","hinglish"].includes(lang)) lang="en";
const t=(a,b,c)=>lang==="hi"?b:lang==="hinglish"?c||a:a;
const local=s=>t(...s.split("|"));
const tabs={
  schemes:["grid","Latest Schemes|नई योजनाएँ|Nayi Yojnayen"],
  updates:["news","Latest Updates|ताज़ा खबरें|Latest Updates"],
  exams:["exam","Govt Exams|सरकारी परीक्षाएँ|Sarkari Exams"],
  agriculture:["leaf","Agriculture|कृषि|Kheti"],
  pensions:["pension","Pensions|पेंशन|Pension"],
  checklist:["list","Form Checklist|फ़ॉर्म चेकलिस्ट|Form Checklist"],
  tools:["tools","Document Tools|दस्तावेज़ टूल|Document Tools"],
  brochure:["book","About & guide|परिचय और गाइड|About & guide"]
};
const regions={central:"Central|केंद्र|Central",up:"Uttar Pradesh|उत्तर प्रदेश",mh:"Maharashtra|महाराष्ट्र",br:"Bihar|बिहार"};
const categories={
  farm:"Agriculture|कृषि|Kheti",bank:"Banking/Loans|बैंकिंग और ऋण|Banking aur loan",
  study:"Education|शिक्षा|Padhai",power:"Energy|ऊर्जा|Bijli",health:"Health|स्वास्थ्य|Sehat",
  home:"Housing|आवास|Awas",pensions:"Pension|पेंशन|Pension",worker:"Small Business|लघु व्यवसाय|Chhota vyapar",
  welfare:"Social Welfare|समाज कल्याण|Samaj kalyan",women:"Women Empowerment|महिला सशक्तिकरण|Mahila sashaktikaran",
  youth:"Youth Skill & Employment|युवा कौशल और रोज़गार|Yuva skills aur rozgaar"
};
const english=(choices,id)=>choices[id]?.split("|")[0]||"";
const localized=(choices,value)=>local(Object.values(choices).find(s=>s.split("|")[0]===value)||"")||value;
const schemes=[
 ["kisan","central","farm",0,"PM-KISAN Samman Nidhi|पीएम-किसान सम्मान निधि","Income support for eligible landholding farmer families, paid in three instalments each year.|पात्र भूमिधारक किसान परिवारों को साल में तीन किस्तों में आय सहायता।|Patra zameendaar kisan parivaron ko saal mein teen kishton mein madad.","pmkisan.gov.in","PM Kisan agriculture farming farmer kisan samman nidhi किसान"],
 ["scholar","up","study",1,"UP Scholarship|यूपी छात्रवृत्ति|UP Scholarship","Pre-matric and post-matric scholarships and fee reimbursement for eligible UP students.|यूपी के पात्र विद्यार्थियों के लिए दशमोत्तर व पूर्वदशम छात्रवृत्ति और शुल्क प्रतिपूर्ति।|UP ke eligible students ke liye pre-matric, post-matric scholarship aur fees ki bharpai.","scholarship.up.gov.in","school college education chhatravritti छात्रवृत्ति"],
 ["solar","central","power",2,"PM Surya Ghar Muft Bijli Yojana|पीएम सूर्य घर मुफ्त बिजली योजना","Subsidy for eligible households installing rooftop solar panels on their homes.|पात्र परिवारों को घर की छत पर सोलर पैनल लगवाने के लिए सब्सिडी।|Eligible gharon ko rooftop solar panels lagwane par subsidy.","www.pmsuryaghar.gov.in","solar electricity power"],
 ["ayushman","central","health",3,"Ayushman Bharat PM-JAY|आयुष्मान भारत पीएम-जय","Hospital care for eligible families at empanelled hospitals. Check your coverage before admission.|पात्र परिवारों के लिए सूचीबद्ध अस्पतालों में इलाज। भर्ती से पहले पात्रता जाँचें।|Listed hospitals mein eligible families ke ilaaj ki suvidha. Admission se pehle eligibility dekhein.","beneficiary.nha.gov.in","health card pmjay"],
 ["awas","central","home",4,"PM Awas Yojana Urban 2.0|प्रधानमंत्री आवास योजना शहरी 2.0","Housing assistance for eligible urban families without a permanent house in India.|भारत में पक्के घर से वंचित पात्र शहरी परिवारों के लिए आवास सहायता।|Jin eligible shahri parivaron ka India mein pakka ghar nahi hai unke liye housing support.","pmaymis.gov.in","pmay home house"],
 ["art","central","worker",5,"PM Vishwakarma|पीएम विश्वकर्मा","Skills training, toolkit support and access to credit for artisans in notified trades.|अधिसूचित ट्रेड के कारीगरों के लिए प्रशिक्षण, टूलकिट सहायता और ऋण सुविधा।|Listed trades ke karigaron ko training, toolkit support aur loan ki suvidha.","pmvishwakarma.gov.in","artisan loan tools"],
 ["kanya","up","women",6,"Mukhyamantri Kanya Sumangala|मुख्यमंत्री कन्या सुमंगला","Stage-wise support for eligible girls in UP, from birth through education.|उत्तर प्रदेश में पात्र बालिकाओं को जन्म से पढ़ाई तक अलग-अलग चरणों में मदद।|UP ki eligible betiyon ko janm se padhai tak alag stages par madad.","mksy.up.gov.in","girls daughter"],
 ["ladki","mh","women",7,"Mukhyamantri Majhi Ladki Bahin|मुख्यमंत्री माझी लाडकी बहीण","Financial support for eligible women in Maharashtra. Check residence and household income rules.|महाराष्ट्र की पात्र महिलाओं को आर्थिक मदद। निवास और पारिवारिक आय की शर्तें जाँचें।|Maharashtra ki eligible mahilaon ke liye financial help. Income aur residence rules dekhein.","ladakibahin.maharashtra.gov.in","women"],
 ["bima","central","farm",8,"PM Fasal Bima Yojana|प्रधानमंत्री फसल बीमा योजना","Crop insurance for notified crops and areas. Check the enrolment window for your season and district.|अधिसूचित क्षेत्रों व फसलों का बीमा। अपने मौसम और ज़िले की पंजीकरण तिथि जाँचें।|Listed areas aur faslon ka insurance. Apne season aur district ki last date dekhein.","pmfby.gov.in","PMFBY insurance"]
];
const agriculture=[schemes[0],schemes[8],
 ["kcc","central","farm",14,"Kisan Credit Card (KCC)|किसान क्रेडिट कार्ड (KCC)","Farm credit for eligible cultivators, including tenant farmers. Ask your bank about the application and repayment terms.|पात्र किसानों और पट्टेदारों के लिए कृषि ऋण। आवेदन और भुगतान की शर्तें बैंक से लें।|Eligible kisano aur tenants ke liye farm loan. Bank se form aur repayment rules lein.","fasalrin.gov.in/eligibility","credit loan"],
 ["darshan","up","farm",9,"UP Agricultural Subsidies|यूपी कृषि अनुदान|UP Krishi Anudan","Find UP farm machinery and input subsidy notices. Select your district and check farmer registration on the DARSHAN portal.|यूपी के कृषि यंत्र व निवेश अनुदान देखें। दर्शन पोर्टल पर ज़िला चुनें और किसान पंजीकरण जाँचें।|UP ki farm machinery aur input subsidy dekhein. DARSHAN par district aur registration check karein.","agridarshan.up.gov.in","darshan"]
];
const pensions=[
 ["old","up","pensions",10,"Old Age Pension|वृद्धावस्था पेंशन|Vridhavastha Pension","UP residents aged 60 or older who meet income and other pension rules. Check rural or urban limits.|यूपी निवासी जिनकी आयु 60 वर्ष या अधिक है। ग्रामीण या शहरी आय सीमा और अन्य पेंशन की शर्त जाँचें।|UP residents 60+ ke liye. Rural ya urban income limit aur doosri pension ke rules check karein.","sspy-up.gov.in","vridhavastha elderly"],
 ["widow","up","pensions",11,"Widow Pension|निराश्रित महिला पेंशन|Vidhwa Pension","For widows in UP who meet financial criteria. Check age, death certificate and existing benefit conditions.|यूपी की आय मानदंड पूरा करने वाली विधवाओं के लिए। आयु, मृत्यु प्रमाणपत्र और अन्य लाभ की शर्तें जाँचें।|UP ki income criteria poori karne wali vidhwa mahilaon ke liye. Age, death certificate aur baaki benefits check karein.","sspy-up.gov.in","vidhwa विधवा"],
 ["disability","up","pensions",12,"Divyang Pension|दिव्यांग पेंशन","For eligible UP residents aged 18+ with certified disability of at least 40%. Income conditions apply.|यूपी के 18 वर्ष या अधिक आयु के पात्र निवासी जिनकी प्रमाणित दिव्यांगता कम से कम 40% है। आय की शर्त लागू है।|UP mein 18+ aur kam se kam 40% certified disability wale residents. Income rules bhi lagu hain.","sspy-up.gov.in","disabled disability"],
 ["apy","central","pensions",13,"Atal Pension Yojana (APY)|अटल पेंशन योजना (APY)","Contributory pension for Indian citizens joining at 18–40 with a savings account. Current or former income-tax payers cannot newly enrol.|18–40 वर्ष के बचत खाताधारी भारतीय नागरिकों के लिए अंशदायी पेंशन। वर्तमान या पूर्व आयकरदाता नया नामांकन नहीं कर सकते।|18–40 saal, Indian citizen aur savings account zaroori. Jo income tax payer hain ya reh chuke hain, naya enrolment nahi kar sakte.","www.indiapost.gov.in/insurance-services/apy","retirement"]
];
const degree="Bachelor’s degree|स्नातक डिग्री|Graduation";
const exams=[
 ["upsc","central","UPSC Civil Services|यूपीएससी सिविल सेवा","upsc.gov.in",degree,"21–32, general category|21–32, सामान्य वर्ग|21–32, general category","CSE IAS IPS UPSC"],
 ["ssc","central","SSC CGL|एसएससी सीजीएल","ssc.gov.in",degree,"Post-specific, see notice|पद के अनुसार, सूचना देखें|Post ke hisaab se","SSC combined graduate"],
 ["rrb","central","Railway RRB NTPC Graduate|रेलवे आरआरबी एनटीपीसी स्नातक","www.rrbcdg.gov.in",degree,"As per current CEN|वर्तमान CEN के अनुसार|Current CEN dekhein","Railways railway"],
 ["ibps","central","IBPS PO / MT|आईबीपीएस पीओ / एमटी","www.ibps.in",degree,"20–30, general category|20–30, सामान्य वर्ग|20–30, general category","bank banking"],
 ["sbi","central","SBI Probationary Officer|एसबीआई प्रोबेशनरी ऑफिसर","sbi.co.in/web/careers/current-openings",degree,"21–30, general category|21–30, सामान्य वर्ग|21–30, general category","banking SBI PO"],
 ["uppsc","up","UPPSC PCS|यूपीपीएससी पीसीएस","uppsc.up.nic.in","Degree, varies by post|स्नातक, पद के अनुसार|Graduation, post ke hisaab se","21–40, general category|21–40, सामान्य वर्ग|21–40, general category","state PSC"],
 ["bpsc","br","BPSC Combined Competitive Exam|बीपीएससी संयुक्त प्रतियोगिता परीक्षा","bpsc.bihar.gov.in",degree,"By post and category|पद और श्रेणी के अनुसार|Post aur category par nirbhar","state PSC CCE"],
 ["police","up","UP Police Constable|यूपी पुलिस आरक्षी","uppbpb.gov.in","Class 12 or equivalent|12वीं या समकक्ष|12th pass ya equivalent","See recruitment cycle|भर्ती विज्ञापन देखें|Bharti notice dekhein","police constable"],
 ["ctet","central","CTET Teaching Eligibility|सीटेट शिक्षक पात्रता","ctet.nic.in","NCTE criteria for Paper I or II|पेपर I या II के लिए NCTE मानदंड|Paper I ya II ke NCTE rules","Check bulletin and hiring rules|बुलेटिन व भर्ती नियम देखें|Bulletin aur recruitment rules dekhein","teacher teaching CTET"]
].map(([id,region,name,host,qual,age,tags])=>[id,region,"exam",null,name,"",host,tags,qual,age]);
exams.push(["nda","central","exam",null,"UPSC NDA & NA (I)|यूपीएससी एनडीए और एनए (I)","","upsc.gov.in","UPSC NDA NA army air force","Class 12, PCM for Air Force and Naval entries|12वीं, वायु व नौसेना के लिए पीसीएम|12th, Air Force aur Navy ke liye PCM","See notice|सूचना देखें|Notice dekhein"]);
const notices={
  upsc:{
    opens:"2027-01-13T00:00:00+05:30",cycle:"2027",
    dates:"Notice 13 Jan 2027 · Prelims 23 May 2027|सूचना 13 जनवरी 2027 · प्रारंभिक परीक्षा 23 मई 2027|Notice 13 Jan 2027 · Prelims 23 May 2027",
    source:"https://www.upsc.gov.in/examination-calendar/"
  },
  police:{
    opens:"2026-12-11T00:00:00+05:30",until:"2027-01-11T00:00:00+05:30",cycle:"2026",
    dates:"Apply 11 Dec 2026 – 10 Jan 2027|आवेदन 11 दिसंबर 2026 – 10 जनवरी 2027|Apply 11 Dec 2026 – 10 Jan 2027",
    age:"On 1 Jul 2026, men 18 to under 22, women 18 to under 25 (UR/EWS)|1 जुलाई 2026 को पुरुष 18 से 22 से कम, महिलाएँ 18 से 25 से कम (सामान्य/EWS)|1 Jul 2026 ko male 18 se 22 se kam, female 18 se 25 se kam (UR/EWS)",
    source:"https://uppbpb.gov.in/FilesUploaded/Notice/Notice_Constable_2026eb1b9005-fc79-4111-bc25-4b935dc60727.pdf"
  },
  nda:{
    opens:"2026-12-02T00:00:00+05:30",until:"2026-12-22T18:00:00+05:30",cycle:"2027",
    dates:"Apply by 22 Dec 2026, 6 pm IST · Exam 11 Apr 2027|आवेदन 22 दिसंबर 2026 शाम 6 बजे तक · परीक्षा 11 अप्रैल 2027|22 Dec 2026 shaam 6 baje IST tak apply karein · Exam 11 Apr 2027",
    age:"Born 1 Jul 2008 – 1 Jul 2011 inclusive|जन्म 1 जुलाई 2008 से 1 जुलाई 2011 तक|DOB 1 Jul 2008 se 1 Jul 2011 tak",
    source:"https://upsc.gov.in/uploads/2026/09/Notif-NDANA-I-27-Engl-02122027.pdf"
  }
};
function examNotice(id,q,age){
  const n=notices[id],now=Date.now();
  let status=t("Status pending live check","स्थिति के लिए लाइव जाँच करें","Status live check karein"),tone="";
  if(n && now<Date.parse(n.opens)){status=t("Upcoming","आगामी","Aane wali");tone="upcoming"}
  else if(n?.until){
    if(now<Date.parse(n.until)){status=t("Active per notice","सूचना के अनुसार सक्रिय","Notice ke mutabik open");tone="active"}
    else status=t("Original deadline passed","मूल समयसीमा बीत गई","Original deadline nikal gayi");
  }
  return `<div class="examStatus"><span class="status ${tone}">${icon("clock")}${status}</span>${n?link(n.source,t("View notice","सूचना देखें","Notice dekhein")):""}</div>${examDetails(local(q),local(n?.age||age),n?local(n.dates):unknown())}`;
}
const directory=[...new Map([...schemes,...exams,...agriculture,...pensions].map(r=>[r[0],r])).values()];
// Reuse the existing artwork, translations and bookmark IDs for seeded schemes.
const legacyIds=new Map([
  ["pm-kisan-samman-nidhi","kisan"],["up-scholarship-pre-post-matric","scholar"],
  ["pm-surya-ghar-muft-bijli-yojana","solar"],["ayushman-bharat-pm-jay","ayushman"],
  ["pm-awas-yojana-urban-2","awas"],["pm-vishwakarma","art"],["up-kanya-sumangala-yojana","kanya"],
  ["pm-fasal-bima-yojana","bima"],["kisan-credit-card","kcc"],["up-krishi-anudan-darshan","darshan"],
  ["up-old-age-pension","old"],["up-widow-pension","widow"],["up-divyang-pension","disability"],
  ["atal-pension-yojana","apy"]
]);
const itemId=item=>Array.isArray(item)?item[0]:legacyIds.get(item.slug)||"scheme:"+item.slug;
const isScheme=row=>["slug","title","state","category"].every(k=>typeof row?.[k]==="string"&&row[k].trim());
const originals=new Map(directory.map(item=>[itemId(item),item]));
const catalog=new Map(originals);
const savedSchemes=read("savedSchemes",[]);
if(Array.isArray(savedSchemes))for(const row of savedSchemes.filter(isScheme))catalog.set(itemId(row),row);
const initial=read("saved",[]);
const saved=new Set(Array.isArray(initial)?initial.filter(id=>catalog.has(id)):[]);
let active="schemes",region="all",category="",timer,requestId=0,pending,chatPending,shotData=null;
const unknown=()=>t("Check official notification.","आधिकारिक अधिसूचना देखें।","Official notification check karein.");
const official=()=>t("Official portal","आधिकारिक पोर्टल","Official portal");
const required=()=>t("Check Required Documents & Rules (AI)","ज़रूरी दस्तावेज़ और नियम जाँचें (AI)","Documents aur Rules Check Karein (AI)");
const button=(action,label,ico="",style="primary")=>`<button type="button" class="${style}" data-do="${action}">${ico?icon(ico):""}${esc(label)}</button>`;
const link=(url,label)=>`<a class="out" rel="noopener noreferrer" target="_blank" href="${esc(url)}">${esc(label)}${icon("open")}</a>`;
function toast(text){
  clearTimeout(timer);$("toast").textContent=text;$("toast").hidden=false;
  timer=setTimeout(()=>$("toast").hidden=true,3300);
}
const label=(id,v)=>{$(id).setAttribute("aria-label",v);$(id).title=v};
function translate(){
  document.documentElement.lang=lang==="en"?"en-IN":lang==="hi"?"hi":"hi-Latn";
  document.querySelectorAll("[data-lang]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.lang===lang));
  $("nav").innerHTML=Object.entries(tabs).map(([id,[ico,s]])=>`<a href="#${id}" ${active===id?'aria-current="page"':""}>${icon(ico)}${local(s)}</a>`).join("");
  label("menu",t("Show or hide all sections","सभी अनुभाग दिखाएँ या छिपाएँ","Saare sections dekhein"));
  $("nav").setAttribute("aria-label",t("Services","सेवाएँ","Services"));
  $("skip").textContent=t("Skip to content","सीधे सामग्री पर जाएँ","Content par jaayen");
  $("savedText").textContent=t("Saved","सहेजे गए","Saved");
  updateCount();
  $("eyebrow").textContent=t("Independent citizen guide","नागरिक सेवाओं के लिए आपका साथी","Aapki independent guide");
  $("headline").innerHTML=t("Find schemes.<br><em>Get form-ready.</em>","योजना खोजें।<br><em>फ़ॉर्म की तैयारी करें।</em>","Yojana khojein.<br><em>Form-ready banein.</em>");
  $("lead").textContent=t("Explore government schemes, exams and the documents you need to apply.","सरकारी योजनाएँ, परीक्षाएँ और आवेदन के लिए ज़रूरी दस्तावेज़ जानें।","Sarkari yojnayen, exams aur apply karne ke liye zaroori documents jaaniye.");
  $("query").placeholder=t("Search schemes, exams or forms…","योजना, परीक्षा या फ़ॉर्म खोजें…","Yojana, exam ya form khojein…");
  $("query").setAttribute("aria-label",$("query").placeholder);
  $("searchBtn").innerHTML=t("Search","खोजें","Search")+icon("arrow");
  $("popular").innerHTML=`<span>${t("Popular","लोकप्रिय","Popular")}</span>`+["kisan","ssc","scholar"].map((id,i)=>`<button data-pop="${id}">${[t("PM-KISAN","पीएम-किसान"),local(exams[1][4]),local(schemes[1][4])][i]}</button>`).join("");
  $("infoLink").textContent=t("About NitiMarg","NitiMarg के बारे में","About NitiMarg");
  $("chatTitle").textContent=$("saathi").textContent=t("Form Saathi","फ़ॉर्म साथी");
  const close=t("Close","बंद करें","Band karein");
  label("closeDialog",close);label("closeChat",close);label("clearChat",t("Clear chat","चैट साफ़ करें","Chat hataayen"));
  label("attach",t("Attach a redacted screenshot","निजी जानकारी छिपाकर स्क्रीनशॉट लगाएँ","Details chhupa kar screenshot lagayen"));
  label("send",t("Send","भेजें","Bhejein"));label("removeImage",t("Remove image","चित्र हटाएँ","Photo hatayen"));
  $("message").placeholder=t("Ask a form question…","फ़ॉर्म का सवाल पूछें…","Form ka sawaal poochhein…");
  $("message").setAttribute("aria-label",$("message").placeholder);
  $("chatWarn").textContent=t("Send shares text and any screenshot with Gemini. Hide names, IDs, bank details and OTPs first.","भेजने पर संदेश और स्क्रीनशॉट Gemini को जाते हैं। नाम, पहचान, बैंक विवरण और OTP पहले छिपाएँ।","Send karne par message aur screenshot Gemini ko jaate hain. Naam, ID, bank details aur OTP pehle chhupayen.");
  if(!$("messages").children.length || $("messages").children.length===1&&!chatPending) welcome();
}
function updateCount(){
  $("count").textContent=saved.size;label("savedBtn",$("savedText").textContent+" ("+saved.size+")");
}
function bookmark(id){
  const on=saved.has(id),text=on?t("Remove from saved","सहेजे गए से हटाएँ","Saved se hatayen"):t("Save","सहेजें","Save");
  return `<button data-save="${esc(id)}" class="save" aria-pressed="${on}" title="${text}" aria-label="${text}">${icon("bookmark")}</button>`;
}
function sourceURL(value,news=false){
  try{
    const u=new URL(value);
    if(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&
      (/(^|\.)(gov|nic)\.in$/.test(u.hostname)||(news&&u.hostname==="news.google.com")))return u.href;
  }catch{}
  return "";
}
const aiButton=(name,url)=>`<button class="checkBtn" data-ai="${esc(name)}" data-url="${esc(url)}">${icon("list")}<span>${required()}</span></button>`;
const detail=(a,b)=>`<div><dt>${a}</dt><dd>${esc(b||unknown())}</dd></div>`;
const examDetails=(q,a,d,deadline)=>`<dl>${detail(t("Qualification","योग्यता"),q)}${detail(t("Age limit","आयु सीमा","Age limit"),a)}${detail(t("Important dates","महत्वपूर्ण तिथियाँ","Dates"),d)}${deadline?detail(t("Last date","अंतिम तिथि","Last date"),deadline):""}</dl>`;
function card(item){
  const row=Array.isArray(item)?null:item,id=itemId(item);
  const [,state,cat,,title,desc,host,,q,age]=originals.get(id)||[];
  const exam=cat==="exam",url=row?sourceURL(row.official_url):"https://"+host;
  const area=row?.state||english(regions,state),type=row?.category||english(categories,cat);
  const name=row?.title||title.split("|")[0],cycle=notices[id]?" "+notices[id].cycle:"";
  const translated=lang!=="en"&&title;
  const summary=translated?local(desc):row?.benefits||desc?.split("|")[0]||unknown();
  const docs=Array.isArray(row?.documents_required)?row.documents_required.join(", "):"";
  const more=row&&(row.eligibility||docs)?`<details class="requirements">
    <summary>${t("Eligibility & documents","पात्रता और दस्तावेज़","Eligibility aur documents")}</summary>
    <dl>${detail(t("Eligibility","पात्रता"),row.eligibility)}${detail(t("Documents","दस्तावेज़"),docs)}</dl></details>`:"";
  const symbol=exam?"exam":({Agriculture:"leaf",Education:"book",Pension:"pension",Health:"pension",Energy:"spark","Banking/Loans":"bank","Small Business":"tools"})[type]||"bank";
  const top=`<span class="badge">${icon(symbol)}${esc(localized(regions,area))}</span>${bookmark(id)}`;
  return `<article class="card">
    <div class="cardTop">${top}</div>
    <div class="cardBody"><h3>${esc(translated?local(title):name)}${cycle}</h3>
    ${exam?examNotice(id,q,age):`<p>${esc(summary)}</p>${more}`}
    <div class="actions">${aiButton(name+cycle+" ("+area+")",url)}
    <div class="row">${url?link(url,official()):""}${exam?button("find-"+id,t("Check status","स्थिति जाँचें","Status dekhein"),"refresh","textBtn"):`<span class="type">${esc(localized(categories,type))}</span>`}</div></div></div></article>`;
}
const grid=items=>`<div class="cards">${items.map(card).join("")}</div>`;
function filters(){
  return `<div class="filters"><div class="chips">${[["all",t("All schemes","सभी योजनाएँ","Sabhi yojnayen")],["central",local(regions.central)],["up",local(regions.up)],["others",t("Other states","अन्य राज्य","Baaki states")]].map(([id,title])=>`<button data-region="${id}" aria-pressed="${region===id}">${title}</button>`).join("")}</div>
  <label class="select">${icon("filter")}<select id="category" aria-label="${t("Category","श्रेणी")}"><option value="">${t("All categories","सभी श्रेणियाँ","Sab categories")}</option>${Object.entries(categories).map(([id,n])=>`<option value="${id}" ${category===id?"selected":""}>${local(n)}</option>`).join("")}</select></label></div>`;
}
let feedRequest,queryText="",results=[],visibleCount=0;
function beginFeed(){
  feedRequest?.abort();
  return feedRequest=new AbortController();
}
async function getJSON(url,controller,ms=11000){
  const timeout=setTimeout(()=>controller.abort(),ms);
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:"omit"});
    if(!response.ok)throw new Error("offline");
    return await response.json();
  }finally{clearTimeout(timeout)}
}
// Production and Capacitor builds embed the fallback. Source previews use the JSON file.
const offlineSchemes=($("offlineSchemes")?Promise.resolve().then(()=>JSON.parse($("offlineSchemes").textContent)):
  getJSON("./assets/offline-fallback-schemes.json",new AbortController(),5000))
  .then(rows=>rows.filter(isScheme)).catch(()=>[]);
const tokens=s=>s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)||[];
function localMatches(items,state,type){
  const words=tokens(queryText);
  return items.filter(item=>{
    const builtIn=Array.isArray(item);
    const area=builtIn?english(regions,item[1]):item.state;
    const group=builtIn?english(categories,item[2]):item.category;
    if(state==="others"?["Central","Uttar Pradesh"].includes(area):state&&state!==area)return false;
    if(type&&type!==group)return false;
    if(!queryText)return true;
    const fields=builtIn?[item[4],item[7],regions[item[1]],categories[item[2]],item[2],item[0]]:
      [item.slug,item.title,item.keywords,item.benefits,item.eligibility];
    const haystack=tokens([area,group,...fields].join(" "));
    return words.length>0&&words.every(w=>haystack.some(term=>term===w||(w.length>=3&&term.startsWith(w))));
  });
}
function showNextPage(){
  const page=results.slice(visibleCount,visibleCount+12);
  $("schemeCards").insertAdjacentHTML("beforeend",page.map(card).join(""));
  visibleCount+=page.length;
  $("moreSchemes").hidden=visibleCount>=results.length;
}
function showResults(rows,localItems,loading=false,answer=null){
  // Keep the familiar featured cards when browsing, but respect search ranking.
  const merged=new Map();
  if(!queryText)for(const item of localItems)merged.set(itemId(item),item);
  for(const row of rows){
    catalog.set(itemId(row),row);
    merged.set(itemId(row),row);
  }
  if(queryText)for(const item of localItems)if(!merged.has(itemId(item)))merged.set(itemId(item),item);
  results=[...merged.values()];
  visibleCount=0;
  const more=button("more",t("Show more","और देखें","Aur dekhein"),"down","outline");
  const clear=button("reset",t("Reset search","खोज रीसेट करें","Search reset karein"),"refresh","outline");
  $("list").innerHTML=results.length?`<div class="cards" id="schemeCards"></div><div id="moreSchemes">${more}</div>`:
    loading||answer?"":`<div class="empty">${t("No matching schemes found.","कोई मिलती योजना नहीं मिली।","Koi scheme nahi mili.")}${clear}</div>`;
  if(results.length)showNextPage();
  if(answer){
    const sources=answer.sources.map(ref=>({url:sourceURL(ref.url),host:ref.host}));
    if(!sources.length||sources.some(ref=>!ref.url))throw new Error("unverified");
    $("list").insertAdjacentHTML("afterbegin",`<section class="box searchAnswer">
      <h3>${t("Live results","लाइव परिणाम","Live results")} · Gemini</h3>
      <p>${esc(answer.text)}</p>
      <div class="row">${sources.map(ref=>link(ref.url,ref.host)).join("")}</div>
      ${sourcePanel({suggestions:answer.suggestions})}</section>`);
  }
  if(queryText&&!loading)$("list").insertAdjacentHTML("beforeend",`<div class="more">${aiButton(queryText,"")}</div>`);
}
function searchStatus(badge,message="",busy=false){
  $("searchStatus").innerHTML=(badge?`<span class="resultBadge">${badge} · ${results.length}</span>`:"")+
    (busy?`<span class="waiting"><i></i>${message}</span>`:message);
}
async function showSchemes(){
  const request=beginFeed();
  const state=region==="others"?"others":english(regions,region),type=english(categories,category);
  const params=new URLSearchParams({q:queryText});
  if(state)params.set("state",state);
  if(type)params.set("category",type);
  const localItems=localMatches(queryText?directory:schemes,state,type);
  const instant=t("Instant results","तुरंत परिणाम","Instant results");
  $("schemeTitle").textContent=queryText?t("Results for ","खोज परिणाम · ","Results · ")+"“"+queryText+"”":local(tabs.schemes[1]);
  $("schemeAction").innerHTML=queryText?button("clearQuery",t("Clear search","खोज हटाएँ","Search hataayen"),"close","outline live"):
    `<a class="outline live" href="#updates">${icon("news")}${local(tabs.updates[1])}</a>`;
  showResults([],localItems,true);
  searchStatus("",t("Checking the directory…","योजनाएँ खोज रहे हैं…","Schemes khoj rahe hain…"),true);
  let rows=[],busy=false;
  try{
    const path=apiURL("search?"+params);
    let data=await getJSON(path+"&phase=instant",request);
    if(request!==feedRequest)return;
    rows=data.schemes.filter(isScheme);
    const live=data.needsLive&&queryText;
    if(live){
      showResults(rows,localItems,true);
      searchStatus(results.length?instant:"",t("Searching official govt portals...","सरकारी पोर्टल पर खोज रहे हैं…","Sarkari portals par khoj rahe hain…"),true);
      data=await getJSON(path,request,40000);
      if(request!==feedRequest)return;
      rows=data.schemes.filter(isScheme);
    }
    busy=data.warning==="busy";
    if(busy||data.warning==="unavailable")throw new Error("unavailable");
    showResults(rows,localItems,false,data.answer);
    searchStatus(results.length?(data.discovered>0?t("Live results","लाइव परिणाम","Live results"):instant):"");
  }catch{
    if(request!==feedRequest)return;
    const offline=await offlineSchemes;
    if(request!==feedRequest)return;
    showResults([...localMatches(offline,state,type),...rows],localItems);
    searchStatus(rows.length?instant:t("Offline results","ऑफ़लाइन परिणाम","Offline results"),
      busy?t("Live search has reached its limit. Try again later.","लाइव खोज की सीमा पूरी हो गई है। बाद में फिर कोशिश करें।","Live search ki limit poori ho gayi hai. Baad mein try karein."):
      t("Live search is unavailable. Browse saved scheme information on this device.","लाइव खोज उपलब्ध नहीं है। इस डिवाइस पर उपलब्ध योजनाएँ देखें।","Live search abhi available nahi hai. Device par available schemes dekhein."));
  }
}
function updateCard(row){
  const url=sourceURL(row?.official_url,true);
  if(!url||!row.title)return "";
  const date=Date.parse(row.published_at||row.created_at);
  const when=Number.isFinite(date)?new Date(date).toLocaleDateString(lang==="hi"?"hi-IN":"en-IN",
    {timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"}):"";
  return `<article class="box update">
    <div class="row"><strong>${esc(row.source||new URL(url).hostname)}</strong><span>${when}</span></div>
    <h3>${esc(row.title)}</h3>${row.summary&&row.summary!==row.title?`<p>${esc(row.summary)}</p>`:""}
    ${link(url,t("Read article","लेख पढ़ें","Article padhein"))}</article>`;
}
async function showUpdates(){
  const request=beginFeed();
  $("updates").innerHTML=`<div class="waiting"><i></i>${t("Loading updates…","खबरें लोड हो रही हैं…","Updates aa rahe hain…")}</div>`;
  try{
    const data=await getJSON(apiURL("updates"),request);
    if(request!==feedRequest)return;
    const cards=data.updates.map(updateCard).join("");
    $("updates").innerHTML=cards?`<div class="topics">${cards}</div>`:
      `<p class="empty">${t("No updates have been published yet.","अभी कोई खबर उपलब्ध नहीं है।","Abhi koi update nahi hai.")}</p>`;
  }catch{
    if(request!==feedRequest)return;
    $("updates").innerHTML=`<div class="empty">${t("Updates are offline. You can still browse schemes on this device.","खबरें उपलब्ध नहीं हैं। कनेक्शन जाँचें।","Updates nahi mile. Internet check karein.")}
      ${button("retryUpdates",t("Try again","फिर कोशिश करें","Retry"),"refresh","outline")}</div>`;
  }
}
function brochure(){
  const topics=[
    ["bank","Aadhaar & bank DBT seeding|आधार और बैंक में डीबीटी सीडिंग|Aadhaar aur bank DBT seeding",
     "For Aadhaar-based transfers, ask your bank to link Aadhaar with consent and update the NPCI mapper. In myAadhaar, check Bank Seeding Status. If it shows the wrong bank or no mapping, take your acknowledgement to the branch. A linked account alone does not confirm scheme eligibility.|आधार आधारित भुगतान के लिए बैंक में सहमति देकर आधार लिंक और NPCI मैपर अपडेट करवाएँ। myAadhaar पर बैंक सीडिंग स्थिति देखें। गलत बैंक या खाली स्थिति दिखे तो रसीद लेकर शाखा जाएँ। लिंक होना योजना की पात्रता की गारंटी नहीं है।|Aadhaar-based DBT ke liye bank ko consent dekar Aadhaar link aur NPCI mapper update karayen. myAadhaar par Bank Seeding Status dekhein. Galat bank ya mapping missing ho to receipt lekar branch jayen. Eligibility alag check hoti hai.","https://myaadhaar.uidai.gov.in/","myAadhaar"],
    ["pdf","Get a document in DigiLocker|डिजिलॉकर से दस्तावेज़ लें|DigiLocker se document lein",
     "Sign in, find the issuing department, choose the document and enter the matching record details. Fetch the record, check Issued Documents and compare the name and date of birth. A scan you upload yourself is different from an issuer’s digital record.|साइन इन करें, जारीकर्ता और दस्तावेज़ चुनें। रिकॉर्ड से मिलती जानकारी भरें और दस्तावेज़ प्राप्त करें। जारी दस्तावेज़ों में नाम व जन्मतिथि मिलाएँ। अपना अपलोड किया स्कैन और विभाग का डिजिटल रिकॉर्ड अलग हैं।|Sign in karke issuer aur document chunein. Record ki details daal kar fetch karein. Issued Documents mein naam aur DOB milayen. Apna scan aur issuer ka digital record alag hote hain.","https://www.digilocker.gov.in/","DigiLocker"],
    ["list","Income, caste & domicile certificates|आय, जाति और निवास प्रमाणपत्र|Income, caste aur domicile certificates",
     "Check the notification for the issuing authority, state or central format and cutoff date. Match the required income year and OBC-NCL or EWS issue window. Check domicile details after an address change. Renew or reissue through your state service if the notice requires it. There is no single renewal period for every form.|अधिसूचना में जारीकर्ता, राज्य या केंद्र का प्रारूप और कटऑफ़ तिथि देखें। आय का वर्ष और OBC-NCL या EWS जारी करने की अवधि मिलाएँ। पता बदलने पर निवास प्रमाणपत्र जाँचें। ज़रूरत पर राज्य पोर्टल से नया प्रमाणपत्र लें। सभी फ़ॉर्म की वैधता अवधि एक नहीं है।|Notification mein authority, state ya central format aur cutoff date padhein. Income year, OBC-NCL ya EWS issue window aur address change ke baad domicile check karein. Zaroorat par state portal se naya certificate lein. Har form ki validity alag ho sakti hai.","https://edistrict.up.gov.in/","UP eDistrict"],
    ["lock","Spot a fake government website|फ़र्ज़ी सरकारी वेबसाइट पहचानें|Fake sarkari site kaise pehchanein",
     "Read the entire domain before the first slash. Check that it ends in .gov.in or .nic.in, or follow the exact board address in its notification. A padlock alone proves no affiliation. Avoid shortened links, remote access apps and payments to personal UPI IDs. Never share an OTP or PIN.|पहले स्लैश से पहले पूरा डोमेन पढ़ें। अंत .gov.in या .nic.in हो या बोर्ड की अधिसूचना का सही पता हो। ताला दिखना सरकारी होने का प्रमाण नहीं है। छोटे लिंक, रिमोट एक्सेस ऐप और व्यक्तिगत UPI पर भुगतान से बचें। OTP या PIN न बताएँ।|Poora domain padhein. End .gov.in ya .nic.in ho ya board ki notification ka exact address ho. Lock icon kaafi nahi hai. Short links, remote access apps aur personal UPI payment se bachein. OTP ya PIN share na karein.","https://cybercrime.gov.in/","cybercrime.gov.in"]
  ];
  return `<section class="box about"><h2>${$("infoLink").textContent}</h2><p>${esc($("disclaimer").textContent)}</p></section>
  <div class="title"><h2>${t("Citizen information guide","नागरिक जानकारी पुस्तिका","Citizen guide")}</h2>${button("print",t("Print / Save Brochure as PDF","प्रिंट करें / PDF सहेजें","Print / PDF save karein"),"print")}</div>
    <div class="topics">${topics.map(([ico,h,p,url,name])=>`<article class="box"><h3>${icon(ico)}${local(h)}</h3><p>${local(p)}</p>${link(url,name)}</article>`).join("")}</div>
    <section class="help box"><h3>${t("Official helplines","आधिकारिक हेल्पलाइन","Official helplines")}</h3>
    <div class="helpLinks">${[["181","Women’s helpline|महिला हेल्पलाइन|Women helpline"],["1076","UP Chief Minister’s helpline|यूपी मुख्यमंत्री हेल्पलाइन|UP CM helpline"],["1930","Report financial cyber fraud immediately|वित्तीय साइबर धोखाधड़ी की तुरंत रिपोर्ट करें|Financial cyber fraud turant report karein"]].map(([num,s])=>`<a href="tel:${num}"><b>${num}</b>${local(s)}</a>`).join("")}</div></section>`;
}
function finder(mode){
  const ex=mode==="exams";
  const desc=ex?t("Search by exam, qualification or state. Live results use official notices.","परीक्षा, योग्यता या राज्य से खोजें। लाइव परिणाम आधिकारिक सूचनाओं पर आधारित हैं।","Exam, qualification ya state daalein. Live results official notices se milte hain."):t("Enter the form name, state and year for eligibility, documents, upload rules, fees and dates.","पात्रता, दस्तावेज़, फ़ाइल नियम, शुल्क और तिथि के लिए फ़ॉर्म का नाम, राज्य और वर्ष लिखें।","Eligibility, documents, file rules, fees aur dates ke liye form ka naam, state aur year likhein.");
  const hint=ex?t("e.g. SSC exams for Class 12","जैसे 12वीं के लिए एसएससी","Jaise 12th pass SSC exams"):t("e.g. UP Scholarship 2026–27","जैसे यूपी छात्रवृत्ति 2026–27","Jaise UP Scholarship 2026–27");
  return `<div class="box finder"><h3>${icon("spark")}${ex?t("Live AI Exam Finder","लाइव AI परीक्षा खोज","Live AI Exam Finder"):t("What will I need to apply?","फ़ॉर्म भरने से पहले क्या लगेगा?","Form bharne se pehle kya lagega?")}</h3><p>${desc}</p>
    <form id="finder" class="search">${icon("search")}<input aria-label="${hint}" name="q" maxlength="180" required placeholder="${hint}"><button class="primary">${ex?t("Find exams","परीक्षा खोजें","Exams khojein"):t("Get checklist","सूची बनाएँ","List banayen")}</button></form>
    <small>${t("Use public form names only. Leave out personal details.","सिर्फ़ फ़ॉर्म का नाम लिखें। निजी जानकारी न दें।","Sirf form ka naam daalein. Personal details na dein.")}</small></div>`;
}
function render(){
  feedRequest?.abort();
  feedRequest=null;
  translate();
  $("hero").hidden=active!=="schemes";
  const heading=local(tabs[active][1]);
  const title=s=>`<div class="title"><h2>${s}</h2></div>`;
  let html="";
  if(active==="schemes"){
    html=`<div class="title"><h2 id="schemeTitle"></h2><div id="schemeAction"></div></div>${filters()}
      <div role="status" id="searchStatus"></div><div id="list"></div>`;
  }else if(active==="updates"){
    html=`<div class="title"><h2>${heading}</h2>${button("latest",t("Check open schemes (AI)","आवेदन की स्थिति जाँचें (AI)","Open schemes check karein (AI)"),"spark","outline live")}</div>
      <div id="updates" aria-live="polite"></div>`;
  }else if(active==="exams"){
    html=title(t("Government exam notifications","सरकारी परीक्षा सूचनाएँ","Sarkari exam notifications"))+finder("exams")+`<p class="note">${t("Directory of recurring exams. Age ranges are indicative. Check the current notice for dates, post-specific rules and relaxations.","नियमित परीक्षाओं की सूची। आयु सीमा सांकेतिक है। तारीखें, पदवार नियम और छूट वर्तमान सूचना से मिलाएँ।","Ye recurring exams hain. Age indicative hai. Dates, post aur relaxation current notice se confirm karein.")}</p>`+grid([...exams].sort((a,b)=>Number(!!notices[b[0]])-Number(!!notices[a[0]])));
  }else if(active==="agriculture"){
    const status="https://www.pmkisan.gov.in/BeneficiaryStatus_New.aspx";
    html=title(t("PM-KISAN & agriculture","पीएम-किसान और कृषि","PM-KISAN aur kheti"))+`<section class="box shortcuts"><h3>${icon("leaf")}${t("PM-KISAN services","पीएम-किसान सेवाएँ","PM-KISAN services")}</h3><p>${t("In Farmers Corner select e-KYC. For instalment history open Know Your Status using your registration number.","किसान कॉर्नर में ई-केवाईसी चुनें। किस्त देखने के लिए पंजीकरण संख्या से अपनी स्थिति जानें।","Farmers Corner mein e-KYC chunein. Kishton ke liye registration number se Know Your Status kholein.")}</p>
    <div class="row">${link("https://pmkisan.gov.in/",t("e-KYC · Farmers Corner","ई-केवाईसी · किसान कॉर्नर"))}${link(status,t("Beneficiary status","लाभार्थी की स्थिति","Beneficiary status"))}${link(status,t("Check instalments","किस्त जाँचें","Kisht dekhein"))}${link("https://www.pmkisan.gov.in/RegistrationFormupdated.aspx",t("New registration","नया पंजीकरण","Naya registration"))}</div></section>`+grid(agriculture);
  }else if(active==="pensions"){
    html=title(t("Pension schemes","पेंशन योजनाएँ","Pension yojnayen"))+`<p class="note">${t("For state benefits, choose your pension category on the UP Integrated Social Pension Portal. APY is a national contributory scheme.","राज्य लाभों के लिए यूपी एकीकृत सामाजिक पेंशन पोर्टल पर श्रेणी चुनें। एपीवाई राष्ट्रीय अंशदायी योजना है।","UP pension portal par category chunein. APY ek national contributory scheme hai.")}</p>`+grid(pensions);
  }else if(active==="checklist"){
    html=title(heading)+finder("checklist")+title(t("Common applications","प्रचलित आवेदन","Popular forms"))+grid([schemes[0],schemes[1],exams[1]]);
  }else if(active==="brochure") html=brochure();
  else html=toolView();
  $("pane").innerHTML=html;
  if(active==="schemes")showSchemes();
  if(active==="updates")showUpdates();
  if(active==="tools")initTool();
  if($("finder"))$("finder").onsubmit=e=>{e.preventDefault();const q=e.target.elements.q.value.trim();if(q)ask(active,q)};
}
function menu(show){
  $("menu").setAttribute("aria-expanded",String(show));
  $("menu").innerHTML=icon(show?"close":"menu");
  $("nav").classList.toggle("expanded",show);
  if(!show)$("nav").scrollLeft=$("nav").querySelector("[aria-current]")?.offsetLeft-18||0;
}
$("menu").onclick=()=>menu(!$("nav").classList.contains("expanded"));
$("nav").addEventListener("click",()=>menu(false));
document.addEventListener("keydown",e=>{if(e.key==="Escape" && $("nav").classList.contains("expanded")){menu(false);$("menu").focus()}});
function navigate(){
  menu(false);
  const id=location.hash.slice(1);
  active=Object.hasOwn(tabs,id)?id:"schemes";
  if($("dialog").open)$("dialog").close();
  closeChat();resetTool();render();
  const current=$("nav").querySelector("[aria-current]");
  $("nav").scrollLeft=current.offsetLeft-20;
  window.scrollTo(0,0);
}
document.addEventListener("nitimarg-back",event=>{
  const detail=$("pane").querySelector("details[open]");
  if($("dialog").open)$("dialog").close();
  else if(!$("chat").hidden)closeChat();
  else if($("nav").classList.contains("expanded"))menu(false);
  else if(detail)detail.open=false;
  else if(active==="schemes"&&queryText){queryText=$("query").value="";showSchemes();window.scrollTo(0,0)}
  else if(event.detail.canGoBack)history.back();
  else if(active!=="schemes")location.replace("#schemes");
  else return;
  event.preventDefault();
});
document.addEventListener("nitimarg-link-error",()=>toast(t("Could not open your browser.","ब्राउज़र नहीं खुल सका।","Browser nahi khula.")));
function popup(title,body,type=""){
  pending?.abort();requestId++;
  $("modalTitle").textContent=title;$("modal").innerHTML=body;$("modal").dataset.type=type;
  $("dialog").classList.toggle("wide",["saved","matches","latest","exams"].includes(type));
  if(!$("dialog").open)$("dialog").showModal();
  $("dialog").scrollTop=0;$("modal").scrollTop=0;
}
$("closeDialog").onclick=()=>$("dialog").close();
$("dialog").addEventListener("close",()=>{if($("dialog").open)return;requestId++;pending?.abort();$("modal").replaceChildren()});
$("dialog").onclick=e=>{if(e.target===$("dialog")&&e.clientX!==0){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}};
function savedView(){
  popup($("savedText").textContent,saved.size?grid([...saved].map(id=>catalog.get(id))):`<p class="empty">${t("Use the bookmark on any card to save it on this device.","इस डिवाइस पर सहेजने के लिए कार्ड पर बुकमार्क दबाएँ।","Save karne ke liye card par bookmark dabayen.")}</p>`,"saved");
}
$("savedBtn").onclick=savedView;
function search(q){
  if(!tokens(q).length)return;
  queryText=$("query").value=q;
  showSchemes();
  $("pane").scrollIntoView({block:"start"});
}
$("global").onsubmit=e=>{e.preventDefault();search($("query").value.trim())};
$("query").oninput=()=>{if(queryText&&!$("query").value){queryText="";showSchemes()}};
document.addEventListener("change",e=>{if(e.target.id==="category"){category=e.target.value;showSchemes()}});
document.addEventListener("click",e=>{
  const b=e.target.closest("button");
  if(!b)return;
  const d=b.dataset;
  if(d.lang&&d.lang!==lang){
    if(working)return;
    lang=d.lang;put("lang",lang);
    if(active==="tools"){translate();translateTool()}else render();
    if(!$("nav").classList.contains("expanded"))menu(false);
    return;
  }
  if(d.save){
    if(saved.has(d.save))saved.delete(d.save);else saved.add(d.save);
    const rows=[...saved].map(id=>catalog.get(id)).filter(isScheme);
    if(!put("savedSchemes",rows)||!put("saved",[...saved]))toast(t("Saved for this session only.","सिर्फ़ इस सत्र में सहेजा।","Sirf is session tak saved."));
    updateCount();
    document.querySelectorAll("[data-save]").forEach(el=>{if(el.dataset.save===d.save)el.outerHTML=bookmark(d.save)});
    if($("dialog").open&&$("modal").dataset.type==="saved")savedView();
    return;
  }
  if(d.pop)return search(local(originals.get(d.pop)[4]));
  if(d.do==="more")return showNextPage();
  if(d.do==="retryUpdates")return showUpdates();
  if(d.do==="clearQuery"){queryText=$("query").value="";showSchemes();$("query").focus();return}
  if(d.region||d.do==="reset"){
    region=d.region||"all";
    if(!d.region){category=$("category").value="";queryText=$("query").value=""}
    document.querySelectorAll("[data-region]").forEach(el=>el.setAttribute("aria-pressed",el.dataset.region===region));
    showSchemes();return;
  }
  if(d.ai)return ask("checklist",d.ai,d.url);
  if(d.tool&&d.tool!==tool){resetTool();tool=d.tool;render();return}
  if(d.do==="print")window.print();
  if(d.do==="latest")ask("latest","Current central and Uttar Pradesh government schemes open for applications");
  if(d.do?.startsWith("find-")){const r=exams.find(r=>r[0]===d.do.slice(5));ask("exams",r[4].split("|")[0],"https://"+r[6])}
});
function errorText(id){
  const errors={
    unconfigured:"Live AI is unavailable. Check the official portal.|लाइव AI उपलब्ध नहीं है। सरकारी पोर्टल देखें।|Live AI available nahi hai. Official portal dekhein.",
    unverified:"No matching official source could be confirmed. Check official notification.|आधिकारिक स्रोत की पुष्टि नहीं हुई। आधिकारिक अधिसूचना देखें।|Official source confirm nahi hua. Official notification check karein.",
    private:"Remove personal numbers and credentials first.|पहले निजी नंबर और पासवर्ड हटाएँ।|Pehle private numbers aur passwords hataayen.",
    busy:"Too many requests. Wait a minute and retry.|एक मिनट रुककर फिर कोशिश करें।|Ek minute baad dobara try karein.",
    image:"Choose a valid JPG, PNG or WebP screenshot.|सही JPG, PNG या WebP स्क्रीनशॉट चुनें।|Sahi JPG, PNG ya WebP screenshot chunein.",
    large:"Choose a smaller file.|छोटी फ़ाइल चुनें।|Chhoti file chunein.",
    timeout:"The search took too long. Try a more specific question.|खोज में अधिक समय लगा। अधिक स्पष्ट सवाल पूछें।|Search timeout hua. Specific sawaal try karein.",
    incomplete:"The answer was incomplete. Try the exact form, year and state.|उत्तर अधूरा था। फ़ॉर्म का नाम, वर्ष और राज्य लिखें।|Answer adhura tha. Form, year aur state daalein.",
    offline:"Online help is unavailable. You can still browse schemes on this device.|इंटरनेट जाँचें या सरकारी पोर्टल खोलें।|Internet check karein ya official portal kholein.",
    provider:"AI is temporarily unavailable. Try again or open the official portal.|AI अभी उपलब्ध नहीं है। दोबारा कोशिश करें या आधिकारिक पोर्टल खोलें।|AI abhi available nahi hai. Retry karein ya official portal kholein."
  };
  return local(errors[id]||errors.provider);
}
async function post(mode,query,controller,image){
  const timer=setTimeout(()=>controller.abort("timeout"),34000);
  try{
    const r=await fetch(apiURL("ask-ai"),{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,credentials:"omit",cache:"no-store",body:JSON.stringify({mode,query,lang,image})});
    const j=await r.json().catch(()=>null);
    if(!r.ok||j?.mode!==mode)throw new Error(r.status===429?"busy":j?.error||"offline");
    return j;
  }catch(e){throw new Error(controller.signal.aborted?"timeout":e instanceof TypeError?"offline":e.message)}
  finally{clearTimeout(timer)}
}
function sourcePanel(j){
  const refs=j.sources||[];
  return (refs.length?`<details class="sources"><summary>${t("Official sources","आधिकारिक स्रोत","Official sources")} (${refs.length})</summary>${refs.map((r,i)=>link(r.url,(i+1)+". "+r.host)).join("")}</details>`:"")+
    (j.suggestions?`<iframe title="Google Search" class="suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" srcdoc="${esc(j.suggestions)}"></iframe>`:"");
}
function result(j){
  let html=`<p class="fine">${new Date(j.asOf).toLocaleString(lang==="hi"?"hi-IN":"en-IN",{timeZone:"Asia/Kolkata"})} IST · ${t("AI summary. Confirm details in the official notice.","AI सारांश। आधिकारिक सूचना से विवरण मिलाएँ।","AI summary. Official notice se confirm karein.")}</p>`;
  if(j.checklist){
    const c=j.checklist;
    const section=(title,items,checks=false)=>`<section class="checkGroup"><h3>${title}</h3>${items.length?items.map((s,i)=>checks?`<label><input type="checkbox">${esc(s)}</label>`:`<p>${i+1}. ${esc(s)}</p>`).join(""):unknown()}</section>`;
    html+=`<h3>${esc(c.name)}</h3>`+section(t("Eligibility summary","पात्रता","Eligibility"),c.eligibility)+section(t("Required documents","ज़रूरी दस्तावेज़","Zaroori documents"),c.documents,true)+section(t("File size & format rules","फ़ाइल का आकार और प्रारूप","File size aur format"),c.files,true)+
      `<dl>${detail(t("Application fee","आवेदन शुल्क","Fees"),c.fee)}${detail(t("Last date","अंतिम तिथि","Last date"),c.deadline)}</dl>`+section(t("Top 3 rejection risks","अस्वीकृति के 3 प्रमुख कारण","Reject hone ke 3 reasons"),c.rejections)+(c.ref&&c.ref.url?link(c.ref.url,official()+" · "+c.ref.host):"");
  }else{
    const statuses={active:t("Active","सक्रिय","Open"),upcoming:t("Upcoming","आगामी","Aane wali"),unknown:unknown()};
    html+=`<div class="cards">${j.items.map(row=>`<article class="box liveResult"><small>${esc(row.region||statuses[row.status])}</small><h3>${esc(row.name)}</h3>
    ${j.mode==="exams"?examDetails(row.qualification,row.age,row.dates,row.deadline):`<p>${esc(row.summary)}</p><dl>${detail(t("Last date","अंतिम तिथि"),row.deadline)}</dl>`}
    <div class="actions">${aiButton(row.name,row.ref.url)}${link(row.ref.url,official()+" · "+row.ref.host)}</div></article>`).join("")}</div>`;
  }
  return html+sourcePanel(j);
}
const waiting=()=>`<div class="waiting" role="status"><i></i>${t("Checking official sources…","आधिकारिक स्रोत जाँचे जा रहे हैं…","Official sources check ho rahe hain…")}</div>`;
async function ask(mode,q,url=""){
  closeChat();
  popup(local(tabs[mode==="latest"?"schemes":mode][1]),waiting(),mode);
  const id=requestId,ctrl=pending=new AbortController();
  try{
    const j=await post(mode,q,ctrl);
    if(id===requestId){
      $("modal").innerHTML=result(j);
      if(url && j.checklist && url!==j.checklist.ref?.url) $("modal").insertAdjacentHTML("beforeend",link(url,t("Application portal","आवेदन पोर्टल","Apply karne ka portal")));
    }
  }catch(e){
    if(id!==requestId)return;
    $("modal").innerHTML=`<div class="empty"><p>${esc(errorText(e.message))}</p>${url?link(url,official()):""}${button("retry",t("Try again","फिर कोशिश करें","Retry"),"refresh","outline")}</div>`;
    $("modal").querySelector("[data-do=retry]").onclick=()=>ask(mode,q,url);
  }
}
// Screenshots use a separate input and an explicit Send action. Toolkit files never enter the chat state.
function bubble(content,mine=false){
  const el=document.createElement("div");el.className=mine?"bubble mine":"bubble";el.innerHTML=content;
  $("messages").append(el);$("messages").scrollTop=$("messages").scrollHeight;return el;
}
function welcome(){
  $("messages").replaceChildren();
  bubble(t("Namaste! I’m Form Saathi. Which form are you working on? You can also attach a screenshot of an error.","नमस्ते! मैं फ़ॉर्म साथी हूँ। आप कौन सा फ़ॉर्म भर रहे हैं? त्रुटि का स्क्रीनशॉट भी लगा सकते हैं।","Namaste! Main Form Saathi hoon. Kaunsa form bhar rahe hain? Error ka screenshot bhi laga sakte hain."));
}
function closeChat(){
  $("chat").hidden=true;$("launcher").setAttribute("aria-expanded","false");$("launcher").hidden=false;
}
$("launcher").onclick=()=>{$("chat").hidden=false;$("launcher").hidden=true;$("launcher").setAttribute("aria-expanded","true");$("message").focus()};
$("closeChat").onclick=closeChat;
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("dialog").open)closeChat()});
let photoID=0,lastQuestion="";
function clearShot(){
  photoID++;shotData=null;$("shot").value="";$("thumb").removeAttribute("src");$("attachment").hidden=true;$("message").required=true;
  $("send").disabled=!!chatPending;
}
$("removeImage").onclick=clearShot;
$("clearChat").onclick=()=>{
  chatPending?.abort();chatPending=null;lastQuestion="";$("message").value="";$("attach").disabled=false;clearShot();welcome();
};
$("attach").onclick=()=>$("shot").click();
$("shot").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  clearShot();const id=photoID;$("send").disabled=true;
  try{
    const canvas=await raster(file,1750);
    const url=canvas.toDataURL("image/jpeg",.82);
    if(id!==photoID)return;
    if(url.length>2796000)throw new Error("large");
    shotData={mimeType:"image/jpeg",data:url.split(",")[1]};
    $("thumb").src=url;$("attachment").hidden=false;$("message").required=false;
    $("attachmentInfo").textContent=t("Check for private details before sending.","भेजने से पहले निजी जानकारी जाँचें।","Send se pehle private details dekhein.");
  }catch(e){if(id===photoID)toast(errorText(e.message==="large"?"large":"image"))}
  finally{if(id===photoID)$("send").disabled=!!chatPending}
};
$("message").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!$("send").disabled)$("chatForm").requestSubmit()}};
$("chatForm").onsubmit=async e=>{
  e.preventDefault();if(chatPending||$("send").disabled)return;
  const q=$("message").value.trim()||(shotData?t("Help me fix this error.","यह त्रुटि कैसे ठीक करूँ?","Ye error kaise theek karun?"):"");
  if(!q)return;
  if(shotData&&!confirm(t("Send this screenshot to Gemini for help? Only proceed if personal details are hidden.","क्या यह स्क्रीनशॉट Gemini को भेजें? केवल निजी जानकारी छिपाने के बाद आगे बढ़ें।","Gemini ko screenshot bhejein? Personal details chhupane ke baad hi OK karein.")))return;
  const img=shotData||undefined;clearShot();$("message").value="";
  bubble((img?icon("image"):"")+esc(q),true);
  const ctrl=chatPending=new AbortController(),row=bubble(waiting());
  $("send").disabled=$("attach").disabled=true;
  try{
    const j=await post("chat",(lastQuestion&&!img?"Previous question: "+lastQuestion.slice(0,125)+"\nNew question: ":"")+q,ctrl,img);
    if(ctrl!==chatPending)return;
    lastQuestion=q;
    row.innerHTML=esc(j.answer)+(j.steps.length?`<ol>${j.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>`:"")+sourcePanel(j);
  }catch(e){row.textContent=errorText(e.message)}
  finally{if(ctrl===chatPending){chatPending=null;$("send").disabled=$("attach").disabled=false;$("messages").scrollTop=$("messages").scrollHeight}}
};

// On-device document tools. Only pinned library scripts are requested, never a file URL.
const libraries={compress:"browser-image-compression@2.0.2/dist/browser-image-compression.js",pdf:"jspdf@4.2.1/dist/jspdf.umd.min.js"};
const scripts={};
function loadLib(key){
  if(!scripts[key]) scripts[key]=new Promise(resolve=>{
    const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/"+libraries[key];
    script.crossOrigin="anonymous";script.referrerPolicy="no-referrer";script.onload=script.onerror=()=>resolve();
    document.head.append(script);setTimeout(resolve,3500);
  });
  return scripts[key];
}
const tools={compress:["image","Exact-KB compressor|चित्र का आकार घटाएँ|Photo compress karein"],pdf:["pdf","Image to PDF|चित्र से PDF|Photo se PDF"],crop:["crop","Crop & enhance|काटें और सुधारें|Crop aur enhance"]};
let tool="compress",files=[],canvas=null,epoch=0,downloadURL="",working=false;
const sizeOf=blob=>(blob.size/1024).toFixed(2)+" KB";
const jpeg=(cv,q)=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error("image")),"image/jpeg",q));
function surface(w,h){
  const cv=document.createElement("canvas");cv.width=Math.max(1,Math.round(w));cv.height=Math.max(1,Math.round(h));
  const ctx=cv.getContext("2d",{alpha:false});ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.imageSmoothingQuality="high";
  return cv;
}
async function raster(file,limit){
  if(file.size>20*1024**2)throw new Error("large");
  if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("image");
  let src,uri;
  try{
    if(window.createImageBitmap)src=await createImageBitmap(file);
    else{src=new Image();src.src=uri=URL.createObjectURL(file);await src.decode()}
    if(!src.width||!src.height||src.width*src.height>64000000)throw new Error("large");
    const k=Math.min(1,limit/Math.max(src.width,src.height)),cv=surface(src.width*k,src.height*k);
    cv.getContext("2d").drawImage(src,0,0,cv.width,cv.height);return cv;
  }finally{src?.close?.();if(uri)URL.revokeObjectURL(uri)}
}
function clearDownload(){
  if(downloadURL)URL.revokeObjectURL(downloadURL);downloadURL="";
  if($("output"))$("output").replaceChildren();
}
function resetTool(){
  epoch++;working=false;clearDownload();files.forEach(f=>URL.revokeObjectURL(f.url));files=[];canvas=null;
}
function toolView(){
  return `<div class="title"><h2>${t("Private document toolkit","निजी दस्तावेज़ टूल","Private document tools")}</h2></div>
  <p class="privacy">${icon("lock")}${t("100% Private: Your Aadhaar/Photos never leave your phone or laptop.","100% निजी: आपका आधार और फ़ोटो आपके फ़ोन या लैपटॉप पर ही रहते हैं।","100% Private: Aapka Aadhaar aur photos phone ya laptop par hi rehte hain.")}</p>
  <div class="toolnav">${Object.entries(tools).map(([id,[ico,s]])=>`<button aria-pressed="${tool===id}" data-tool="${id}">${icon(ico)}${local(s)}</button>`).join("")}</div>
  <section class="box desk"><div class="drop"><label class="upload">${icon("upload")}<b>${tool==="pdf"?t("Add document photos","दस्तावेज़ की फ़ोटो जोड़ें","Photos jodein"):t("Choose a photo or signature","फ़ोटो या हस्ताक्षर चुनें","Photo ya signature chunein")}</b>
  <span>JPG · PNG · WebP · 20 MB ${tool==="pdf"?"× 12":""}</span>
  <input type="file" id="docs" accept="image/jpeg,image/png,image/webp" ${tool==="pdf"?"multiple":""}></label>
  <div id="preview"></div></div>
  <div class="options"><h3>${local(tools[tool][1])}</h3>
  ${tool==="compress"?`<p>${t("Choose the portal’s size limit. Review the result for legibility before uploading.","पोर्टल की आकार सीमा चुनें। अपलोड से पहले स्पष्टता जाँचें।","Portal ki size limit chunein. Upload se pehle quality dekhein.")}</p>
  <div class="chips">${[20,50,100].map(n=>`<button data-kb="${n}" aria-pressed="${n===50}">${n} KB</button>`).join("")}</div>
  <label>${t("Target size in KB","लक्ष्य आकार KB में","Target KB")}<input type="number" min="2" max="5120" step="1" value="50" id="kb" required></label>
  <label><input id="exact" type="checkbox">${t("Match exact bytes with blank JPEG padding","खाली JPEG पैडिंग से सटीक आकार बनाएँ","Blank JPEG padding se exact size banayen")}</label><small>${t("Default output stays at or below the target. 1 KB = 1024 bytes.","सामान्य फ़ाइल सीमा के अंदर रहती है। 1 KB = 1024 बाइट।","Default output target ya usse kam hai. 1 KB = 1024 bytes.")}</small>`:
  tool==="pdf"?`<p>${t("Use the arrows to arrange pages. Each photo fits on its own A4 page without cropping.","तीरों से पन्नों का क्रम बदलें। हर फ़ोटो बिना कटे एक A4 पन्ने पर आएगी।","Arrows se order badlein. Har photo alag A4 page par bina crop fit hogi.")}</p><label>${t("PDF quality","PDF गुणवत्ता","PDF quality")}<select id="quality"><option value="0.72">${t("Balanced","संतुलित","Balanced")}</option><option value="0.5">${t("Smaller file","छोटी फ़ाइल","Small file")}</option><option value="0.9">${t("Fine print","बारीक अक्षर","Fine print")}</option></select></label>`:
  `<p>${t("Trim each edge. The preview shows what will be saved.","किनारों को काटें। पूर्वावलोकन जैसा ही चित्र सहेजा जाएगा।","Edges trim karein. Preview jaisa hi save hoga.")}</p>
  ${["Left|बायाँ|Left","Right|दायाँ|Right","Top|ऊपर|Top","Bottom|नीचे|Bottom"].map((s,i)=>`<label class="range">${local(s)}<input id="edge${i}" type="range" min="0" max="90" value="0"><output>0%</output></label>`).join("")}
  <label><input id="gray" type="checkbox">${t("Grayscale","श्वेत-श्याम","Black and white")}</label>
  <label><input id="contrast" type="checkbox">${t("Boost contrast","कंट्रास्ट बढ़ाएँ","Contrast badhayen")}</label>`}
  <div class="row"><button id="make" class="primary" disabled>${tool==="pdf"?t("Create PDF","PDF बनाएँ","PDF banayen"):tool==="compress"?t("Compress JPG","JPG छोटा करें","Compress JPG"):t("Prepare JPG","JPG तैयार करें","JPG banayen")}</button>
  ${button("clear",t("Reset","रीसेट","Reset"),"refresh","textBtn")}</div><div id="output" aria-live="polite"></div></div></section>`;
}
function translateTool(){
  if(working)return;
  const values=[...document.querySelectorAll(".options input,.options select")].map(el=>[el.id,el.value,el.checked]);
  $("pane").innerHTML=toolView();
  for(const [id,val,checked] of values){$(id).value=val;if(checked!==undefined)$(id).checked=checked}
  initTool();updateTool();showFiles();
}
function crop(){
  const [l,r,t,b]=[0,1,2,3].map(i=>Number($("edge"+i).value)/100);
  const w=canvas.width,h=canvas.height,cv=surface(w*(1-l-r),h*(1-t-b)),ctx=cv.getContext("2d");
  ctx.drawImage(canvas,w*l,h*t,cv.width,cv.height,0,0,cv.width,cv.height);
  const gray=$("gray").checked,contrast=$("contrast").checked;
  if(gray||contrast){
    const data=ctx.getImageData(0,0,cv.width,cv.height),a=data.data;
    for(let i=0;i<a.length;i+=4){
      if(gray)a[i]=a[i+1]=a[i+2]=a[i]*.299+a[i+1]*.587+a[i+2]*.114;
      if(contrast)for(let j=0;j<3;j++)a[i+j]=(a[i+j]-128)*1.38+138;
    }
    ctx.putImageData(data,0,0);
  }
  return cv;
}
function showFiles(){
  $("make").disabled=working||!files.length;
  $("preview").replaceChildren();
  if(!files.length)return;
  if(tool!=="pdf"){
    const cv=tool==="crop"?crop():canvas;
    const meta=document.createElement("small");meta.textContent=cv.width+" × "+cv.height+" px · "+sizeOf(files[0].file);
    $("preview").append(cv,meta);return;
  }
  $("preview").innerHTML=files.map(({url,file},i)=>`<div class="page"><img src="${url}" alt=""><span>${i+1}. ${esc(file.name)}</span>
    ${[["up",t("Move up","ऊपर","Upar"),i===0],["down",t("Move down","नीचे","Neeche"),i===files.length-1],["trash",t("Remove","हटाएँ","Hatayen"),false]].map(([action,txt,off])=>`<button aria-label="${txt}" data-move="${action}" data-index="${i}" ${off?"disabled":""}>${icon(action)}</button>`).join("")}</div>`).join("");
}
function updateTool(){
  clearDownload();
  if(tool==="compress")document.querySelectorAll("[data-kb]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.kb===$("kb").value));
  if(tool==="crop"){
    for(let i=0;i<4;i++){
      const el=$("edge"+i);el.max=Math.min(90,98-Number($("edge"+(i^1)).value));el.nextElementSibling.textContent=el.value+"%";
    }
    if(canvas)showFiles();
  }
}
// JPEG COM segments have a 16-bit length. Padding is opt-in and never reuses EXIF or source bytes.
function padJpeg(blob,limit){
  let left=limit-blob.size;const pieces=[blob.slice(0,2)];
  if(left<0||left>0&&left<4)throw new Error("size");
  while(left>0){
    let n=Math.min(left,65537);if(left>n&&left-n<4)n-=4;
    const bytes=new Uint8Array(n);bytes.set([255,254,(n-2)>>8,(n-2)&255]);pieces.push(bytes);left-=n;
  }
  return new Blob([...pieces,blob.slice(2)],{type:"image/jpeg"});
}
async function compress(source,file,limit,exact){
  const max=exact?limit-4:limit;
  let cv=source,best;
  await loadLib("compress");
  if(window.imageCompression && file.size>max){
    try{
      const b=await window.imageCompression(file,{maxSizeMB:max/1048576,maxWidthOrHeight:2600,useWebWorker:false,fileType:"image/jpeg",preserveExif:false,maxIteration:8});
      if(b.size<=max&&b.type==="image/jpeg")best=b;
    }catch{/* Canvas encoding below also works without the CDN. */}
  }
  for(let pass=0;pass<14;pass++){
    let low=.28,high=.99,good=null;
    const min=await jpeg(cv,low);
    if(min.size<=max){
      good=min;
      for(let i=0;i<8;i++){
        const quality=(low+high)/2,blob=await jpeg(cv,quality);
        if(blob.size>max) high=quality;
        else{low=quality;good=blob}
      }
      if(!best||good.size>=best.size*.92)best=good;
      break;
    }
    const ratio=Math.min(.87,Math.sqrt(max/min.size)*.95),next=surface(cv.width*ratio,cv.height*ratio);
    next.getContext("2d").drawImage(source,0,0,next.width,next.height);cv=next;
  }
  if(!best||best.size>limit)throw new Error("size");
  return exact?padJpeg(best,limit):best;
}
// Minimal JPEG-only PDF writer for offline use if jsPDF is unavailable.
async function offlinePDF(pages){
  const segments=[],offsets=[0];let position=0;
  const write=x=>{segments.push(x);position+=typeof x==="string"?x.length:x.size};
  const object=(id,body)=>{offsets[id]=position;write(id+" 0 obj\n"+body+"\nendobj\n")};
  write("%PDF-1.4\n");object(1,"<< /Type /Catalog /Pages 2 0 R >>");
  object(2,`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>3+i*3+" 0 R").join(" ")}] >>`);
  pages.forEach(({blob,w,h,x,y,width,height},i)=>{
    const id=3+i*3,ops=`q ${width} 0 0 ${height} ${x} ${y} cm /P Do Q`;
    object(id,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /P ${id+2} 0 R >> >> /Contents ${id+1} 0 R >>`);
    object(id+1,`<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`);
    offsets[id+2]=position;
    write(`${id+2} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${blob.size} >>\nstream\n`);
    write(blob);write("\nendstream\nendobj\n");
  });
  const start=position;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  offsets.slice(1).forEach(n=>write(String(n).padStart(10,"0")+" 00000 n \n"));
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(segments,{type:"application/pdf"});
}
async function makePDF(items,quality,id){
  await loadLib("pdf");
  const pages=[];
  for(const item of items){
    if(id!==epoch)throw new Error("cancel");
    const cv=await raster(item.file,quality>.8?2150:1650),w=cv.width,h=cv.height;
    const k=Math.min(555/w,802/h),width=Math.round(w*k),height=Math.round(h*k);
    pages.push({blob:await jpeg(cv,quality),w,h,x:(595-width)/2,y:(842-height)/2,width,height});
    cv.width=1;
  }
  if(window.jspdf?.jsPDF){
    const pdf=new window.jspdf.jsPDF({unit:"pt",format:"a4",compress:true});
    for(const [i,p] of pages.entries()){
      if(i)pdf.addPage();
      pdf.addImage(new Uint8Array(await p.blob.arrayBuffer()),"JPEG",p.x,p.y,p.width,p.height,"page"+i);
    }
    return pdf.output("blob");
  }
  return offlinePDF(pages);
}
function busy(on){
  working=on;
  document.querySelectorAll(".desk input,.desk select,.desk button").forEach(el=>el.disabled=on);
  if(!on)showFiles();
  if(on)$("output").innerHTML='<div class="waiting"><i></i>'+t("Processing locally…","डिवाइस पर काम जारी है…","Device par kaam ho raha hai…")+'</div>';
}
function initTool(){
  const input=$("docs");
  input.onchange=async()=>{
    if(working||!input.files.length)return;
    const selected=Array.from(input.files);input.value="";
    if(tool==="pdf"&&files.length+selected.length>12)return toast(t("Maximum 12 pages.","अधिकतम 12 पन्ने।","Max 12 pages."));
    const id=++epoch;clearDownload();busy(true);
    try{
      for(const file of selected){
        const cv=await raster(file,tool==="pdf"?180:2600);
        if(id!==epoch)return;
        if(tool!=="pdf"){files=[];canvas=cv;files.push({file,url:""})}
        else{const preview=await jpeg(cv,.76);if(id!==epoch)return;files.push({file,url:URL.createObjectURL(preview)})}
      }
      if(id===epoch)$("output").replaceChildren();
    }catch(e){if(id===epoch)$("output").textContent=errorText(e.message==="large"?"large":"image")}
    finally{if(id===epoch)busy(false)}
  };
  $("pane").querySelector(".options").oninput=updateTool;
  $("pane").querySelector(".desk").onclick=e=>{
    const d=e.target.closest("button")?.dataset;
    if(!d||working)return;
    if(d.do==="clear"){resetTool();render();return}
    if(d.kb){$("kb").value=d.kb;updateTool()}
    if(d.move){
      const i=Number(d.index),j=d.move==="up"?i-1:i+1;
      if(d.move==="trash")URL.revokeObjectURL(files.splice(i,1)[0].url);
      else [files[i],files[j]]=[files[j],files[i]];
      clearDownload();showFiles();
    }
  };
  $("make").onclick=async()=>{
    if(!files.length||working||tool==="compress"&&!$("kb").reportValidity())return;
    const id=++epoch;clearDownload();busy(true);
    try{
      const blob=tool==="pdf"?await makePDF(files.slice(),Number($("quality").value),id):
        tool==="crop"?await jpeg(crop(),.93):await compress(canvas,files[0].file,Number($("kb").value)*1024,$("exact").checked);
      if(id!==epoch)return;
      downloadURL=URL.createObjectURL(blob);
      const ext=tool==="pdf"?"pdf":"jpg";
      $("output").innerHTML=`${tool==="pdf"?"":`<img alt="${t("Output preview","परिणाम","Preview")}" src="${downloadURL}">`}<a class="primary" download="NitiMarg-${tool}.${ext}" href="${downloadURL}">${icon("download")}${t("Download","डाउनलोड","Download")} ${ext.toUpperCase()} · ${sizeOf(blob)}</a>`;
    }catch{if(id===epoch)$("output").textContent=t("Could not process this file. Try a different image or a larger target.","फ़ाइल तैयार नहीं हुई। दूसरी फ़ोटो या बड़ा आकार चुनें।","Doosri photo ya bada target try karein.")}
    finally{if(id===epoch)busy(false)}
  };
}
window.addEventListener("hashchange",navigate);
navigate();

