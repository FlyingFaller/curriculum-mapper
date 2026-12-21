/**
 * Parses the UI state object into the flattened, numerical data structures
 * required by the solver.
 */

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
        tags: state.tags,
        courseTags,
        whitelist,
        allCourses
    };
}