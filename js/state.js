/**
 * Centralized data store (Schema v2).
 * Manages persistent curriculum state, derived cell/schedule lookups,
 * cross-cutting mutations, and v1 -> v2 hydration.
 */
import exampleSchedule from '../example_schedule.json';

export const State = {
    schemaVersion: 2,

    // Persistent Document Data
    terms: [],
    tags: [],
    courses: [],
    whitelist: [],
    schedules: [],
    activeScheduleId: null,

    // Ephemeral Runtime & UI State
    generatedSchedules: [],
    compactMode: true,
    showBreakdown: false,
    selectedCourseId: null,
    pinnedNode: null,
    hoveredScheduleId: null,
    pinnedScheduleId: null,

    // --- Lookups & Derived Getters ---
    getTerm(id) { return this.terms.find(t => t.id === id) || null; },
    getTag(id) { return this.tags.find(t => t.id === id) || null; },
    getCourse(id) { return this.courses.find(c => c.id === id) || null; },
    getSchedule(id) {
        if (!id) return null;
        return this.schedules.find(s => s.id === id)
            || this.generatedSchedules.find(s => s.id === id)
            || null;
    },

    get activeSchedule() { return this.schedules.find(s => s.id === this.activeScheduleId) || null; },
    get displayedScheduleId() { return this.pinnedScheduleId || this.hoveredScheduleId || this.activeScheduleId; },
    get displayedSchedule() { return this.getSchedule(this.displayedScheduleId); },
    get isPreviewMode() { return this.displayedScheduleId !== this.activeScheduleId; },

    _pruneTermBucket(schedule, termId) {
        const bucket = schedule?.terms?.[termId];
        if (!bucket) return;
        if (bucket.active && bucket.active.length === 0) delete bucket.active;
        if (bucket.lockedCourses && bucket.lockedCourses.length === 0) delete bucket.lockedCourses;
        if (!bucket.locked) delete bucket.locked;
        if (Object.keys(bucket).length === 0) delete schedule.terms[termId];
    },

    // --- Offering, Cell & Lock Helpers ---
    hasOffering(courseId, termId) {
        const course = this.getCourse(courseId);
        return Boolean(course?.offerings && termId in course.offerings);
    },

    isCourseActive(courseId, termId, schedule = this.displayedSchedule) {
        return this.hasOffering(courseId, termId)
            && Boolean(schedule?.terms?.[termId]?.active?.includes(courseId));
    },

    isTermLocked(termId, schedule = this.displayedSchedule) {
        return Boolean(schedule?.terms?.[termId]?.locked);
    },

    isCourseLocked(courseId, termId, schedule = this.displayedSchedule) {
        return this.isCourseActive(courseId, termId, schedule)
            && Boolean(schedule?.terms?.[termId]?.lockedCourses?.includes(courseId));
    },

    /** True if a course instance is locked via either its term or an individual card lock. */
    isEffectivelyLocked(courseId, termId, schedule = this.displayedSchedule) {
        if (!this.isCourseActive(courseId, termId, schedule)) return false;
        return this.isTermLocked(termId, schedule) || this.isCourseLocked(courseId, termId, schedule);
    },

    /** Returns 'active', 'hidden', or null (not offered). */
    getCellStatus(courseId, termId, schedule = this.displayedSchedule) {
        if (!this.hasOffering(courseId, termId)) return null;
        return this.isCourseActive(courseId, termId, schedule) ? 'active' : 'hidden';
    },

    getActiveCoursesInTerm(termId, schedule = this.displayedSchedule) {
        return (schedule?.terms?.[termId]?.active || []).filter(cId => this.hasOffering(cId, termId));
    },

    setCellActive(courseId, termId, isActive, schedule = this.activeSchedule) {
        if (!schedule || !this.hasOffering(courseId, termId)) return false;
        if (!schedule.terms) schedule.terms = {};

        if (isActive) {
            const bucket = (schedule.terms[termId] ??= {});
            bucket.active ??= [];
            if (bucket.active.includes(courseId)) return false;
            bucket.active.push(courseId);
        } else {
            const bucket = schedule.terms[termId];
            if (!bucket?.active?.includes(courseId)) return false;
            bucket.active = bucket.active.filter(id => id !== courseId);
            this._pruneTermBucket(schedule, termId);
        }

        if (this.schedules.includes(schedule)) schedule.lastModified = Date.now();
        return true;
    },

    toggleTermLock(termId, schedule = this.activeSchedule) {
        if (!schedule || !this.getTerm(termId)) return false;
        if (!schedule.terms) schedule.terms = {};

        const isLocked = this.isTermLocked(termId, schedule);
        if (isLocked) {
            delete schedule.terms[termId].locked;
            this._pruneTermBucket(schedule, termId);
        } else {
            (schedule.terms[termId] ??= {}).locked = true;
        }

        if (this.schedules.includes(schedule)) schedule.lastModified = Date.now();
        return true;
    },

    toggleCourseLock(courseId, termId, schedule = this.activeSchedule) {
        if (!schedule || !this.hasOffering(courseId, termId) || this.isTermLocked(termId, schedule)) return false;
        if (!schedule.terms) schedule.terms = {};

        const isLocked = this.isCourseLocked(courseId, termId, schedule);
        if (isLocked) {
            const bucket = schedule.terms[termId];
            bucket.lockedCourses = bucket.lockedCourses.filter(id => id !== courseId);
            this._pruneTermBucket(schedule, termId);
        } else {
            // Auto-activate hidden card before locking
            this.setCellActive(courseId, termId, true, schedule);
            const bucket = (schedule.terms[termId] ??= {});
            bucket.lockedCourses ??= [];
            if (!bucket.lockedCourses.includes(courseId)) bucket.lockedCourses.push(courseId);
        }

        if (this.schedules.includes(schedule)) schedule.lastModified = Date.now();
        return true;
    },
    
    getOfferingMeetings(courseId, termId) {
        const meetings = this.getCourse(courseId)?.offerings?.[termId]?.meetings;
        return Array.isArray(meetings) ? meetings : [];
    },

    setOfferingMeetings(courseId, termId, meetings) {
        const offering = this.getCourse(courseId)?.offerings?.[termId];
        if (!offering) return false;
        if (Array.isArray(meetings) && meetings.length > 0) {
            offering.meetings = meetings;
        } else {
            delete offering.meetings;
        }
        return true;
    },

    // --- Initialization ---
    initDefault() {
        this.terms = [
            { id: 't-1', name: 'AUT 26', color: '' },
            { id: 't-2', name: 'WIN 27', color: '' },
            { id: 't-3', name: 'SPR 27', color: '' },
            { id: 't-4', name: 'AUT 27', color: '' },
            { id: 't-5', name: 'WIN 28', color: '' },
            { id: 't-6', name: 'SPR 28', color: '' }
        ];
        this.tags = [];
        this.courses = [];
        this.whitelist = [];
        this.generatedSchedules = [];

        this.activeScheduleId = 'sched-' + Date.now();
        this.schedules = [{
            id: this.activeScheduleId,
            name: 'Draft Schedule',
            lastModified: Date.now(),
            terms: {}
        }];

        this.compactMode = true;
        this.showBreakdown = false;
        this.selectedCourseId = null;
        this.pinnedNode = null;
        this.hoveredScheduleId = null;
        this.pinnedScheduleId = null;
    },

    initExample() {
        try {
            if (!exampleSchedule || (!exampleSchedule.terms?.length && !exampleSchedule.courses?.length)) {
                this.initDefault();
                return;
            }
            // Clone before hydrating so runtime edits never mutate the imported module object
            this.hydrate(structuredClone(exampleSchedule));
        } catch (e) {
            console.error("Failed to load example schedule, falling back to blank default.", e);
            this.initDefault();
        }
    },

    // --- Cross-Cutting Mutations ---
    removeOffering(courseId, termId) {
        const course = this.getCourse(courseId);
        if (!course?.offerings || !(termId in course.offerings)) return;

        delete course.offerings[termId];
        [...this.schedules, ...this.generatedSchedules].forEach(sched => {
            const bucket = sched.terms?.[termId];
            if (!bucket) return;
            if (bucket.active) bucket.active = bucket.active.filter(id => id !== courseId);
            if (bucket.lockedCourses) bucket.lockedCourses = bucket.lockedCourses.filter(id => id !== courseId);
            this._pruneTermBucket(sched, termId);
        });
    },

    updateCourseId(oldId, newId) {
        const course = this.getCourse(oldId);
        if (!course) return;
        course.id = newId;

        [...this.schedules, ...this.generatedSchedules].forEach(sched => {
            Object.values(sched.terms || {}).forEach(bucket => {
                if (bucket.active) bucket.active = bucket.active.map(id => id === oldId ? newId : id);
                if (bucket.lockedCourses) bucket.lockedCourses = bucket.lockedCourses.map(id => id === oldId ? newId : id);
            });
        });

        this.courses.forEach(c => {
            c.prereqs = c.prereqs.map(req => req === oldId ? newId : req);
            c.coreqs = c.coreqs.map(req => req === oldId ? newId : req);
            c.joint = c.joint.map(req => req === oldId ? newId : req);
        });
        this.whitelist = this.whitelist.map(req => req === oldId ? newId : req);
    },

    deleteCourse(courseId) {
        this.courses = this.courses.filter(c => c.id !== courseId);

        [...this.schedules, ...this.generatedSchedules].forEach(sched => {
            Object.keys(sched.terms || {}).forEach(tId => {
                const bucket = sched.terms[tId];
                if (bucket.active) bucket.active = bucket.active.filter(id => id !== courseId);
                if (bucket.lockedCourses) bucket.lockedCourses = bucket.lockedCourses.filter(id => id !== courseId);
                this._pruneTermBucket(sched, tId);
            });
        });

        this.courses.forEach(c => {
            c.prereqs = c.prereqs.filter(req => req !== courseId);
            c.coreqs = c.coreqs.filter(req => req !== courseId);
            c.joint = c.joint.filter(req => req !== courseId);
        });
        this.whitelist = this.whitelist.filter(req => req !== courseId);
    },

    // --- Serialization & Hydration ---
    serialize() {
        return {
            schemaVersion: this.schemaVersion,
            activeScheduleId: this.activeScheduleId,
            whitelist: this.whitelist,
            terms: this.terms,
            tags: this.tags,
            courses: this.courses,
            schedules: this.schedules
        };
    },

    hydrate(parsed) {
        this.generatedSchedules = [];
        this.selectedCourseId = null;
        this.pinnedNode = null;
        this.hoveredScheduleId = null;
        this.pinnedScheduleId = null;

        if (parsed.schemaVersion === 2) {
            this.terms = parsed.terms || [];
            this.tags = parsed.tags || [];
            this.whitelist = parsed.whitelist || [];
            this.courses = (parsed.courses || []).map(c => ({ offerings: {}, tagIds: [], ...c }));
            this.schedules = parsed.schedules || [];
            this.activeScheduleId = parsed.activeScheduleId || this.schedules[0]?.id || null;
            return;
        }

        this._migrateFromV1(parsed);
    },

    _migrateFromV1(parsed) {
        this.terms = parsed.terms || [];
        this.tags = (parsed.tags || []).map(t => ({ constraints: null, ...t }));
        this.whitelist = parsed.whitelist || [];

        let rawSchedules = [];
        if (parsed.schedules && !Array.isArray(parsed.schedules)) {
            rawSchedules = Object.entries(parsed.schedules);
        } else if (parsed.schedule) {
            rawSchedules = [['sched-' + Date.now(), { name: 'Imported Schedule', lastModified: Date.now(), grid: parsed.schedule }]];
        } else {
            rawSchedules = [['sched-' + Date.now(), { name: 'Draft Schedule', lastModified: Date.now(), grid: {} }]];
        }

        // Normalize legacy cells & union all offerings across schedules
        const offeringsByCourse = new Map();
        const normGrids = new Map();

        rawSchedules.forEach(([schedId, sched]) => {
            const grid = {};
            for (const [cId, termMap] of Object.entries(sched.grid || {})) {
                for (const [tId, val] of Object.entries(termMap || {})) {
                    const isVisible = typeof val === 'object' ? (val.active ? !val.hidden : null) : val;
                    if (typeof isVisible !== 'boolean') continue;
                    (grid[cId] ??= {})[tId] = isVisible;
                    if (!offeringsByCourse.has(cId)) offeringsByCourse.set(cId, new Set());
                    offeringsByCourse.get(cId).add(tId);
                }
            }
            normGrids.set(schedId, grid);
        });

        this.courses = Object.values(parsed.courses || {}).map(({ tags, ...rest }) => {
            const offeredTerms = offeringsByCourse.get(rest.id) || new Set();
            const offerings = {};
            this.terms.forEach(t => { if (offeredTerms.has(t.id)) offerings[t.id] = {}; });
            return { ...rest, tagIds: tags || [], offerings };
        });

        this.schedules = rawSchedules.map(([id, sched]) => {
            const grid = normGrids.get(id) || {};
            const terms = {};
            this.terms.forEach(term => {
                const active = this.courses.filter(c => grid[c.id]?.[term.id] === true).map(c => c.id);
                if (active.length > 0) terms[term.id] = { active };
            });
            return { id, name: sched.name || 'Untitled Schedule', lastModified: sched.lastModified || Date.now(), terms };
        });

        const hasActive = this.schedules.some(s => s.id === parsed.activeScheduleId);
        this.activeScheduleId = hasActive ? parsed.activeScheduleId : this.schedules[0].id;
    }
};