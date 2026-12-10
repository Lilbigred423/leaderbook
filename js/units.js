// Unit list. The ONLY source is the Utah National Guard's official units page:
//   https://guard.utah.gov/units/
// Names are copied from that page. Two obvious typos on the page were corrected ("211sth" to "211th", "3nd" to "3rd").
// To update the list, edit this file to match the official page. Do not add units from any other source.
// Each unit has a permanent id (group key + code). Never change an id once people have joined with it.
const UNIT_GROUPS = [
  {k:'19SFG', name:'19th Special Forces Group (Airborne)', units:[
    ['HQ', 'Group Headquarters (Camp Williams)'],
    ['GSB', 'Group Support Battalion (Utah)'],
    ['1BN', '1st Battalion (Utah, Washington, Texas)'],
    ['2BN', '2nd Battalion (West Virginia, Ohio, Rhode Island)'],
    ['5BN', '5th Battalion (Colorado, California, Texas)']]},
  {k:'65FAB', name:'65th Field Artillery Brigade', units:[
    ['HQ', 'Brigade Headquarters'],
    ['145-HHB', '1st Battalion, 145th Field Artillery Regiment: Headquarters Battery (Spanish Fork)'],
    ['145-A', '1st Battalion, 145th Field Artillery Regiment: Alpha Battery (Brigham City)'],
    ['145-B', '1st Battalion, 145th Field Artillery Regiment: Bravo Battery (Manti)'],
    ['145-C', '1st Battalion, 145th Field Artillery Regiment: Charlie Battery (Spanish Fork)'],
    ['214-FSC', '214th Forward Support Company (Tooele)'],
    ['222-HHB', '2nd Battalion, 222nd Field Artillery: Headquarters Battery (Cedar City)'],
    ['222-A', '2nd Battalion, 222nd Field Artillery: Alpha Battery (Richfield)'],
    ['222-B', '2nd Battalion, 222nd Field Artillery: Bravo Battery (St. George)'],
    ['222-C', '2nd Battalion, 222nd Field Artillery: Charlie Battery (Beaver)'],
    ['213-FSC', '213th Forward Support Company (St. George)'],
    ['190-SIG', '190th Signal Company (Bluffdale)']]},
  {k:'97TC', name:'97th Troop Command', units:[
    ['HQ', '97th Troop Command (Draper)'],
    ['85-CST', '85th Weapons of Mass Destruction-Civil Support Team (Salt Lake City)'],
    ['23-BAND', '23rd Army Band (Lehi)'],
    ['128-MPAD', '128th Mobile Public Affairs Detachment (Lehi)'],
    ['174-CPT', 'Detachment 3, 174th Cyber Protection Team (Draper)'],
    ['653-TDT', '653rd Trial Defense Team (Draper)'],
    ['MEDDET', 'Utah Medical Readiness Detachment (Camp Williams)'],
    ['625-HHD', '625th Military Police Battalion: Headquarters and Headquarters Detachment'],
    ['118-TC', '625th Military Police Battalion: 118th Transportation Company'],
    ['118-TC-D1', '625th Military Police Battalion: 118th Transportation Company, Detachment 1'],
    ['115-SMC', '625th Military Police Battalion: 115th Support Maintenance Company (Draper)'],
    ['144-MED', '625th Military Police Battalion: 144th Medical Company, Area Support (Camp Williams, Bluffdale)']]},
  {k:'97ATC', name:'97th Aviation Troop Command', units:[
    ['HQ', '97th Aviation Troop Command Headquarters (West Jordan)'],
    ['DET50', 'Detachment 50, Operational Support Airlift Aviation (Salt Lake City)'],
    ['641-D4', 'Detachment 4, C Company, 2nd Battalion, 641st Aviation (St. Cloud, Minnesota)'],
    ['112-D2', 'Detachment 2, 1st Battalion, 112th Aviation (St. Cloud, Minnesota)'],
    ['1-211-HHC', '1st Battalion, 211th Aviation Regiment: Headquarters Company (West Jordan)'],
    ['1-211-A', '1st Battalion, 211th Aviation Regiment: A Company'],
    ['1-211-B', '1st Battalion, 211th Aviation Regiment: B Company'],
    ['1-211-C', '1st Battalion, 211th Aviation Regiment: C Company'],
    ['1-211-D', '1st Battalion, 211th Aviation Regiment: D Company'],
    ['1-211-E', '1st Battalion, 211th Aviation Regiment: E Company'],
    ['2-211-HHC', '2nd Battalion, 211th Aviation Regiment: Headquarters Company (West Jordan)'],
    ['2-211-A', '2nd Battalion, 211th Aviation Regiment: A Company'],
    ['2-211-D5', '2nd Battalion, 211th Aviation Regiment: Detachment 5, D Company'],
    ['2-211-E', '2nd Battalion, 211th Aviation Regiment: E Company'],
    ['2-211-G2', '2nd Battalion, 211th Aviation Regiment: Detachment 2, G Company (Davenport, Iowa)']]},
  {k:'204MEB', name:'204th Maneuver Enhancement Brigade', units:[
    ['HSC', 'Headquarters Support Company'],
    ['217-SIG', '217th Signal Company'],
    ['115-EFD', '115th Engineer Facilities Detachment'],
    ['1457-HHC', '1457th Engineer Battalion: Headquarters and Headquarters Company'],
    ['1457-FSC', '1457th Engineer Battalion: 1457th Forward Supply Company'],
    ['116-ENG', '1457th Engineer Battalion: 116th Engineer Company'],
    ['116-ENG-D1', '1457th Engineer Battalion: 116th Engineer Company, Detachment 1'],
    ['1-204-HHC', '1-204th Infantry Battalion: Headquarters and Headquarters Company'],
    ['1-204-A', '1-204th Infantry Battalion: A Company'],
    ['1-204-B', '1-204th Infantry Battalion: B Company'],
    ['1-204-C', '1-204th Infantry Battalion: C Company'],
    ['MCPOD', 'Main Command Post Operational Detachment, 4th Infantry Division']]},
  {k:'300MI', name:'300th Military Intelligence Brigade (Linguists)', units:[
    ['HQ', 'Headquarters Company (Draper)'],
    ['141-A', '141st Military Intelligence Battalion (Linguist): A Company (St. George)'],
    ['141-B', '141st Military Intelligence Battalion (Linguist): B Company (Orem)'],
    ['141-IC', '141st Military Intelligence Battalion (Linguist): IC Detachment (Orem)'],
    ['141-D', '141st Military Intelligence Battalion (Linguist): D Company (Draper)'],
    ['141-E', '141st Military Intelligence Battalion (Linguist): E Company (Draper)'],
    ['142-A', '142nd Military Intelligence Battalion (Linguist): A Company (Camp Williams)'],
    ['142-B', '142nd Military Intelligence Battalion (Linguist): B Company (Logan)'],
    ['142-IC', '142nd Military Intelligence Battalion (Linguist): IC Detachment (North Salt Lake)'],
    ['142-D', '142nd Military Intelligence Battalion (Linguist): D Company (Ogden)'],
    ['142-E', '142nd Military Intelligence Battalion (Linguist): E Company (Ogden)'],
    ['223-BN', '223rd Military Intelligence Battalion (Linguist) (California)'],
    ['260-BN', '260th Military Intelligence Battalion (Linguist) (Florida)'],
    ['341-BN', '341st Military Intelligence Battalion (Linguist) (Washington)']]},
  {k:'640RTI', name:'640th Regiment, Regional Training Institute (Camp Williams)', units:[
    ['1BN', '1st Battalion, Noncommissioned Officers Academy'],
    ['2BN', '2nd Battalion, Signals'],
    ['3BN', '3rd Battalion, Artillery'],
    ['4BN', '4th Battalion, Military Intelligence']]},
  {k:'151WG', name:'151st Wing (Utah Air National Guard)', units:[
    ['STAFF', 'Wing Staff'],
    ['OG', 'Operations Group'],
    ['191-ARS', '191st Air Refueling Squadron'],
    ['151-OSS', '151st Operations Support Squadron'],
    ['MXG', 'Maintenance Group'],
    ['151-AMXS', '151st Aircraft Maintenance Squadron'],
    ['151-MXS', '151st Maintenance Squadron'],
    ['151-MOF', '151st Maintenance Operations Flight'],
    ['MSG', 'Mission Support Group'],
    ['151-CES', '151st Civil Engineer Squadron'],
    ['151-SFS', '151st Security Forces Squadron'],
    ['151-LRS', '151st Logistics Readiness Squadron'],
    ['151-FSS', '151st Force Support Squadron'],
    ['151-CF', '151st Communications Flight'],
    ['130-EIS', '130th Engineering Installation Squadron'],
    ['MDG', 'Medical Group'],
    ['151-MDS', '151st Medical Squadron'],
    ['151-MED-D1', '151st Medical, Detachment 1'],
    ['ISRG', 'Intelligence, Surveillance & Reconnaissance Group'],
    ['169-IS', '169th Intelligence Squadron'],
    ['151-ISS', '151st Intelligence Support Squadron']]}
];
// Flat list. id looks like "65FAB-145-A". Names carry their parent so they read clearly on their own.
const UNITS = [];
UNIT_GROUPS.forEach(g => g.units.forEach(u => UNITS.push({ id: g.k + '-' + u[0], group: g.name, name: u[1] })));
const unitById = id => UNITS.find(u => u.id === id);
const unitName = id => { const u = unitById(id); return u ? u.name : (id || ''); };
const unitFull = id => { const u = unitById(id); return u ? u.group + ': ' + u.name : (id || ''); };
window.UNIT_GROUPS = UNIT_GROUPS; window.UNITS = UNITS; window.unitById = unitById; window.unitName = unitName; window.unitFull = unitFull;
