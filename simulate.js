const { allocateToken, addDoctor, generateSlots, addPatient, cancelToken, markNoShow,
        doctors, slots, tokens, patients, STATUS, getDate } = require('./server.js');

// Reset
doctors.clear(); slots.clear(); tokens.clear(); patients.clear();

const SOURCES = ['WALK_IN', 'ONLINE_BOOKING', 'FOLLOW_UP', 'PAID_PRIORITY', 'EMERGENCY'];

console.log('\n========== OPD DAY SIMULATION ==========\n');
const date = getDate(1);
console.log(`Date: ${date}\n`);

// Setup doctors
const doc1 = addDoctor('Dr. Sharma', 'General Medicine', 8);
const doc2 = addDoctor('Dr. Patel', 'Pediatrics', 10);
const doc3 = addDoctor('Dr. Gupta', 'Orthopedics', 6);

// Generate slots
const allSlots = [
    ...generateSlots(doc1.id, date),
    ...generateSlots(doc2.id, date),
    ...generateSlots(doc3.id, date)
];

console.log(`Setup: 3 doctors, ${allSlots.length} slots\n`);

// Phase 1: Online bookings
console.log('--- PHASE 1: Online Bookings ---');
let booked = 0;
for (let i = 0; i < 40; i++) {
    const p = addPatient(`Online Patient ${i+1}`);
    const slot = allSlots[Math.floor(Math.random() * allSlots.length)];
    const res = allocateToken(p.id, p.name, slot.doctorId, slot.id, 'ONLINE_BOOKING');
    if (res.success) booked++;
}
console.log(`Completed ${booked} online bookings\n`);

// Phase 2: Walk-ins and others
console.log('--- PHASE 2: OPD Hours ---');
let emergency = 0, walkins = 0, preemptions = 0;

for (let i = 0; i < 60; i++) {
    const p = addPatient(`OPD Patient ${i+1}`);
    const slot = allSlots[Math.floor(Math.random() * allSlots.length)];
    const source = SOURCES[Math.floor(Math.random() * SOURCES.length)];
    
    const res = allocateToken(p.id, p.name, slot.doctorId, slot.id, source);
    if (res.success) {
        if (source === 'EMERGENCY') { emergency++; console.log(`🚨 EMERGENCY: ${p.name} -> ${res.token.tokenNumber}`); }
        if (source === 'WALK_IN') walkins++;
        if (res.message.includes('preempted')) { preemptions++; console.log(`   ↳ ${res.message}`); }
    }
}

console.log(`\nProcessed: ${walkins} walk-ins, ${emergency} emergencies, ${preemptions} preemptions\n`);

// Simulate some cancellations
console.log('--- PHASE 3: Cancellations & No-shows ---');
let cancelled = 0, noShows = 0;
const tokenList = [...tokens.values()];

for (let t of tokenList.slice(0, 10)) {
    if (Math.random() < 0.3 && t.status === STATUS.ALLOCATED) {
        cancelToken(t.id);
        cancelled++;
        console.log(`❌ Cancelled: ${t.tokenNumber}`);
    }
}

for (let t of tokenList.slice(10, 20)) {
    if (Math.random() < 0.2 && t.status === STATUS.ALLOCATED) {
        markNoShow(t.id);
        noShows++;
        console.log(`👻 No-show: ${t.tokenNumber}`);
    }
}

// Complete remaining
let completed = 0;
for (let t of tokens.values()) {
    if (t.status === STATUS.ALLOCATED) {
        t.status = STATUS.COMPLETED;
        completed++;
    }
}

// Summary
console.log('\n========== END OF DAY SUMMARY ==========\n');

const allTokens = [...tokens.values()];
const byStatus = {}, bySource = {};
allTokens.forEach(t => {
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    bySource[t.source] = (bySource[t.source] || 0) + 1;
});

console.log(`Total Patients: ${patients.size}`);
console.log(`Total Tokens: ${tokens.size}\n`);

console.log('By Status:');
Object.entries(byStatus).forEach(([k, v]) => console.log(`  ${k}: ${v}`));

console.log('\nBy Source:');
Object.entries(bySource).forEach(([k, v]) => console.log(`  ${k}: ${v}`));

const totalCapacity = allSlots.reduce((s, sl) => s + sl.maxCapacity, 0);
const used = allSlots.reduce((s, sl) => s + sl.allocated.length, 0);
console.log(`\nSlot Utilization: ${used}/${totalCapacity} (${(used/totalCapacity*100).toFixed(1)}%)`);

console.log('\n=========================================\n');
process.exit(0);
