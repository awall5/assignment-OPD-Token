const express = require('express');
const app = express();
app.use(express.json());

app.get('/', (req, res) => {
    res.json({ message: 'OPD Token Allocation Engine API', endpoints: ['/api/doctors', '/api/slots', '/api/tokens', '/api/patients'] });
});

const doctors = new Map();
const slots = new Map();
const tokens = new Map();
const patients = new Map();
let tokenCounter = 0;

const PRIORITY = { EMERGENCY: 5, PAID_PRIORITY: 4, FOLLOW_UP: 3, ONLINE_BOOKING: 2, WALK_IN: 1 };
const STATUS = { ALLOCATED: 'ALLOCATED', WAITLIST: 'WAITLIST', CHECKED_IN: 'CHECKED_IN', 
                 IN_PROGRESS: 'IN_PROGRESS', COMPLETED: 'COMPLETED', CANCELLED: 'CANCELLED', NO_SHOW: 'NO_SHOW' };

const uuid = () => Math.random().toString(36).substr(2, 9);
const getDate = (days = 0) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().split('T')[0]; };

function allocateToken(patientId, patientName, doctorId, slotId, source) {
    const slot = slots.get(slotId);
    const doctor = doctors.get(doctorId);
    
    if (!slot || !doctor) return { success: false, error: 'Invalid slot or doctor' };
    if (slot.date < getDate()) return { success: false, error: 'Cannot book past slots' };
    
    for (let t of tokens.values()) {
        if (t.patientId === patientId && t.slotId === slotId && t.status !== STATUS.CANCELLED) 
            return { success: false, error: 'Already booked' };
    }
    
    const token = {
        id: uuid(),
        tokenNumber: `TKN-${String(++tokenCounter).padStart(3, '0')}`,
        patientId, patientName, doctorId, slotId,
        source, priority: PRIORITY[source],
        status: STATUS.ALLOCATED,
        queuePosition: null,
        waitlistPosition: null,
        createdAt: new Date()
    };
    tokens.set(token.id, token);
    
    if (slot.allocated.length < slot.maxCapacity) {
        slot.allocated.push(token.id);
        reorderQueue(slotId);
        return { success: true, token, message: `Allocated at position ${token.queuePosition}` };
    }
    
    if (source === 'EMERGENCY' || (PRIORITY[source] - getLowestPriority(slotId) >= 2)) {
        const bumped = bumpLowestPriority(slotId);
        slot.allocated.push(token.id);
        reorderQueue(slotId);
        return { success: true, token, message: `Allocated (preempted ${bumped})` };
    }
    
    token.status = STATUS.WAITLIST;
    slot.waitlist.push(token.id);
    sortWaitlist(slotId);
    token.waitlistPosition = slot.waitlist.indexOf(token.id) + 1;
    return { success: true, token, message: `Added to waitlist at position ${token.waitlistPosition}` };
}

function getLowestPriority(slotId) {
    const slot = slots.get(slotId);
    let min = 99;
    for (let tid of slot.allocated) {
        const t = tokens.get(tid);
        if (t && t.priority < min) min = t.priority;
    }
    return min;
}

function bumpLowestPriority(slotId) {
    const slot = slots.get(slotId);
    let lowest = null, minP = 99;
    for (let tid of slot.allocated) {
        const t = tokens.get(tid);
        if (t && t.source !== 'EMERGENCY' && t.priority < minP) { lowest = t; minP = t.priority; }
    }
    if (lowest) {
        slot.allocated = slot.allocated.filter(id => id !== lowest.id);
        lowest.status = STATUS.WAITLIST;
        slot.waitlist.unshift(lowest.id);
        return lowest.tokenNumber;
    }
    return null;
}

function reorderQueue(slotId) {
    const slot = slots.get(slotId);
    slot.allocated.sort((a, b) => {
        const ta = tokens.get(a), tb = tokens.get(b);
        return (tb.priority - ta.priority) || (ta.createdAt - tb.createdAt);
    });
    slot.allocated.forEach((id, i) => { tokens.get(id).queuePosition = i + 1; });
}

function sortWaitlist(slotId) {
    const slot = slots.get(slotId);
    slot.waitlist.sort((a, b) => {
        const ta = tokens.get(a), tb = tokens.get(b);
        return (tb.priority - ta.priority) || (ta.createdAt - tb.createdAt);
    });
}

function promoteFromWaitlist(slotId) {
    const slot = slots.get(slotId);
    if (slot.waitlist.length && slot.allocated.length < slot.maxCapacity) {
        const tid = slot.waitlist.shift();
        const t = tokens.get(tid);
        t.status = STATUS.ALLOCATED;
        t.waitlistPosition = null;
        slot.allocated.push(tid);
        reorderQueue(slotId);
        return t.tokenNumber;
    }
    return null;
}

function cancelToken(tokenId) {
    const token = tokens.get(tokenId);
    if (!token || token.status === STATUS.CANCELLED) return { success: false, error: 'Invalid or already cancelled' };
    
    const slot = slots.get(token.slotId);
    slot.allocated = slot.allocated.filter(id => id !== tokenId);
    slot.waitlist = slot.waitlist.filter(id => id !== tokenId);
    token.status = STATUS.CANCELLED;
    
    const promoted = promoteFromWaitlist(token.slotId);
    return { success: true, message: 'Cancelled', promoted };
}

function markNoShow(tokenId) {
    const token = tokens.get(tokenId);
    if (!token) return { success: false, error: 'Not found' };
    
    const slot = slots.get(token.slotId);
    slot.allocated = slot.allocated.filter(id => id !== tokenId);
    token.status = STATUS.NO_SHOW;
    
    const promoted = promoteFromWaitlist(token.slotId);
    return { success: true, message: 'Marked no-show', promoted };
}

function addDoctor(name, specialization, maxPatients = 10) {
    const doc = { id: uuid(), name, specialization, maxPatients };
    doctors.set(doc.id, doc);
    return doc;
}

function generateSlots(doctorId, date) {
    const times = ['09:00-10:00', '10:00-11:00', '11:00-12:00', '12:00-13:00', '14:00-15:00', '15:00-16:00', '16:00-17:00'];
    const doc = doctors.get(doctorId);
    return times.map(time => {
        const [start, end] = time.split('-');
        const slot = { id: uuid(), doctorId, date, startTime: start, endTime: end, 
                       maxCapacity: doc.maxPatients, allocated: [], waitlist: [], status: 'SCHEDULED' };
        slots.set(slot.id, slot);
        return slot;
    });
}

function addPatient(name) {
    const p = { id: uuid(), name };
    patients.set(p.id, p);
    return p;
}

app.get('/api/health', (req, res) => res.json({ status: 'ok', doctors: doctors.size, slots: slots.size, tokens: tokens.size }));

app.get('/api/doctors', (req, res) => res.json([...doctors.values()]));
app.post('/api/doctors', (req, res) => res.json(addDoctor(req.body.name, req.body.specialization, req.body.maxPatients)));
app.post('/api/doctors/:id/slots', (req, res) => res.json(generateSlots(req.params.id, req.body.date)));

app.get('/api/slots', (req, res) => {
    let result = [...slots.values()];
    if (req.query.date) result = result.filter(s => s.date === req.query.date);
    if (req.query.doctorId) result = result.filter(s => s.doctorId === req.query.doctorId);
    res.json(result);
});

app.get('/api/slots/:id/queue', (req, res) => {
    const slot = slots.get(req.params.id);
    if (!slot) return res.status(404).json({ error: 'Not found' });
    res.json({
        slot,
        doctor: doctors.get(slot.doctorId),
        queue: slot.allocated.map(id => tokens.get(id)),
        waitlist: slot.waitlist.map(id => tokens.get(id))
    });
});

app.post('/api/slots/:id/delay', (req, res) => {
    const slot = slots.get(req.params.id);
    if (!slot) return res.status(404).json({ error: 'Not found' });
    slot.delayMinutes = req.body.minutes;
    slot.status = 'DELAYED';
    res.json({ success: true, slot });
});

app.post('/api/tokens', (req, res) => {
    const { patientId, patientName, doctorId, slotId, source } = req.body;
    const result = allocateToken(patientId, patientName, doctorId, slotId, source);
    res.status(result.success ? 201 : 400).json(result);
});

app.get('/api/tokens', (req, res) => res.json([...tokens.values()]));
app.get('/api/tokens/:id', (req, res) => res.json(tokens.get(req.params.id) || { error: 'Not found' }));

app.post('/api/tokens/:id/cancel', (req, res) => res.json(cancelToken(req.params.id)));
app.post('/api/tokens/:id/no-show', (req, res) => res.json(markNoShow(req.params.id)));

app.post('/api/tokens/:id/check-in', (req, res) => {
    const t = tokens.get(req.params.id);
    if (!t) return res.status(404).json({ error: 'Not found' });
    t.status = STATUS.CHECKED_IN;
    res.json({ success: true, token: t });
});

app.post('/api/tokens/:id/start', (req, res) => {
    const t = tokens.get(req.params.id);
    if (!t) return res.status(404).json({ error: 'Not found' });
    t.status = STATUS.IN_PROGRESS;
    res.json({ success: true, token: t });
});

app.post('/api/tokens/:id/complete', (req, res) => {
    const t = tokens.get(req.params.id);
    if (!t) return res.status(404).json({ error: 'Not found' });
    t.status = STATUS.COMPLETED;
    res.json({ success: true, token: t });
});

app.post('/api/patients', (req, res) => res.json(addPatient(req.body.name)));
app.get('/api/patients', (req, res) => res.json([...patients.values()]));

app.get('/api/admin/stats', (req, res) => {
    const allTokens = [...tokens.values()];
    const byStatus = {}, bySource = {};
    allTokens.forEach(t => {
        byStatus[t.status] = (byStatus[t.status] || 0) + 1;
        bySource[t.source] = (bySource[t.source] || 0) + 1;
    });
    res.json({ total: allTokens.length, byStatus, bySource });
});

app.post('/api/admin/reset', (req, res) => {
    doctors.clear(); slots.clear(); tokens.clear(); patients.clear(); tokenCounter = 0;
    res.json({ success: true });
});

const PORT = 3000;
app.listen(PORT, () => console.log(`OPD Token Engine running on http://localhost:${PORT}`));

module.exports = { allocateToken, cancelToken, markNoShow, addDoctor, generateSlots, addPatient, 
                   doctors, slots, tokens, patients, PRIORITY, STATUS, getDate };
