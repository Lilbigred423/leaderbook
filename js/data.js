'use strict';
// Constants, soldier fields and local storage (key stays 'leaderbook.v1').
// ---------- constants ----------
const KEY = 'leaderbook.v1';
const RANKS = ['PV1','PV2','PFC','SPC','CPL','SGT','SSG','SFC','MSG','1SG','SGM','CSM','WO1','CW2','CW3','2LT','1LT','CPT','CIV'];
const STATUSES = ['Present','Duty','Leave','Pass','Sick Call','Quarters','Appointment','TDY','School','Hospital','AWOL','Other'];
const PRESENT = ['Present','Duty'];
const COUNSEL_TYPES = ['Initial','Monthly','Quarterly','Event','Performance','Promotion','Corrective','Separation','Other'];
const MON = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const DAY = 864e5;

const SOLDIER_FIELDS = [
  {sec:'Basic'},
  {k:'rank',l:'Rank',t:'select',o:RANKS},
  {k:'last',l:'Last name',req:1},
  {k:'first',l:'First name'},
  {k:'position',l:'Duty position'},
  {k:'squad',l:'Squad / Team'},
  {k:'mos',l:'MOS'},
  {k:'status',l:'Status',t:'select',o:STATUSES},
  {sec:'Key Dates'},
  {k:'dob',l:'Date of birth',t:'date'},
  {k:'dor',l:'Date of rank',t:'date'},
  {k:'basd',l:'BASD',t:'date'},
  {k:'arrived',l:'Arrived unit',t:'date'},
  {k:'ets',l:'ETS',t:'date'},
  {sec:'Contact'},
  {k:'phone',l:'Phone',t:'tel'},
  {k:'email',l:'Email',t:'email'},
  {k:'address',l:'Address',t:'area'},
  {sec:'Family / Emergency'},
  {k:'marital',l:'Marital status',t:'select',o:['Single','Married','Divorced','Separated','Widowed']},
  {k:'spouse',l:'Spouse'},
  {k:'children',l:'Children',t:'area'},
  {k:'ecName',l:'Emergency contact'},
  {k:'ecPhone',l:'Emergency phone',t:'tel'},
  {sec:'Readiness'},
  {k:'acft',l:'ACFT score',t:'number'},
  {k:'acftDate',l:'ACFT date',t:'date'},
  {k:'weapon',l:'Weapon qual',t:'select',o:['Expert','Sharpshooter','Marksman','Unqualified']},
  {k:'qualDate',l:'Qual date',t:'date'},
  {k:'bodyComp',l:'Body comp (AR 600-9)',t:'select',o:['Pass','Fail','Exempt']},
  {k:'bodyCompDate',l:'Body comp date',t:'date'},
  {k:'profile',l:'Profile',t:'select',o:['None','Temporary','Permanent']},
  {k:'profileExp',l:'Profile expires',t:'date'},
  {k:'medpros',l:'MEDPROS',t:'select',o:['Green','Amber','Red']},
  {k:'dental',l:'Dental class',t:'select',o:['1','2','3','4']},
  {sec:'Career'},
  {k:'schools',l:'Schools / Courses',t:'area'},
  {k:'awards',l:'Awards',t:'area'},
  {k:'goals',l:'Goals',t:'area'},
  {sec:'Notes'},
  {k:'notes',l:'Notes',t:'area'}
];
const HEADER_KEYS = ['rank','last','first','position','squad','status'];

// ---------- storage ----------
const DEFAULT_CHAIN = ['Battalion Commander','Battalion CSM','Company Commander','First Sergeant','Platoon Leader'];
function blank(){
  return {soldiers:[],counselings:[],tasks:[],notes:[],profile:{},chain:DEFAULT_CHAIN.map((r,i) => ({id:'c'+i, role:r, name:'', phone:'', order:i+1})),settings:{unit:'',counselDays:30}};
}
function normalize(d){
  const b = blank(); d = d || {};
  const out = {
    soldiers: Array.isArray(d.soldiers) ? d.soldiers : [],
    counselings: Array.isArray(d.counselings) ? d.counselings : [],
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    notes: Array.isArray(d.notes) ? d.notes : [],
    profile: Object.assign({}, d.profile || {}),
    chain: Array.isArray(d.chain) ? d.chain : b.chain,
    settings: Object.assign(b.settings, d.settings || {})
  };
  if (!out.profile.unit && out.settings.unit) out.profile.unit = out.settings.unit;
  return out;
}
function load(){ try { return normalize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(e){ return blank(); } }
let db = load();
function save(){
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { setTimeout(() => toast('Warning: could not save on this device'), 1900); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});
