/**
 * Parses the UI state object into the flattened, numerical data structures
 * required by the solver.
 */

import { Utils } from '../utils.js';

export function parseCurriculumState(state) {
    const termIds = state.terms.map(t => t.id);
    const termNames = {};
    state.terms.forEach(t => termNames[t.id] = t.name);
    const numTerms = termIds.length;

    const whitelist = new Set(state.whitelist || []);
    const courseCredits = {};
    const coursePrereqs = {};
    const courseCoreqs = {};
    const courseTags = {};
    const availability = {};

    const activeSched = state.activeSchedule;
    const allCourses = state.courses.map(c => c.id);

    const lockedTerms = [];
    const lockedCourses = [];
    const timeConflicts = {};

    termIds.forEach((tId, tIdx) => {
        if (state.isTermLocked(tId, activeSched)) {
            lockedTerms.push(tIdx);
        } else {
            const lockedList = activeSched?.terms?.[tId]?.lockedCourses || [];
            lockedList.forEach(cId => {
                if (state.isCourseActive(cId, tId, activeSched)) {
                    lockedCourses.push({ courseId: cId, termIdx: tIdx });
                }
            });
        }

        const activeInTerm = state.getActiveCoursesInTerm(tId, activeSched);
        const conflicts = [];
        for (let i = 0; i < activeInTerm.length; i++) {
            const c1 = activeInTerm[i];
            const m1 = state.getOfferingMeetings(c1, tId);
            if (m1.length === 0) continue;

            for (let j = i + 1; j < activeInTerm.length; j++) {
                const c2 = activeInTerm[j];
                const m2 = state.getOfferingMeetings(c2, tId);
                if (Utils.meetingsOverlap(m1, m2)) {
                    conflicts.push([c1, c2]);
                }
            }
        }
        if (conflicts.length > 0) timeConflicts[tIdx] = conflicts;
    });

    state.courses.forEach(course => {
        const cId = course.id;
        courseCredits[cId] = course.credits || 0;
        coursePrereqs[cId] = course.prereqs || [];
        courseCoreqs[cId] = course.coreqs || [];
        courseTags[cId] = course.tagIds || [];

        availability[cId] = [];
        termIds.forEach((tId, tIdx) => {
            if (state.isCourseActive(cId, tId, activeSched)) {
                availability[cId].push(tIdx);
            }
        });
    });

    return {
        numTerms,
        termNames,
        termIds,
        courseCredits,
        coursePrereqs,
        courseCoreqs,
        availability,
        lockedTerms,
        lockedCourses,
        timeConflicts,
        tags: state.tags,
        courseTags,
        whitelist,
        allCourses
    };
}