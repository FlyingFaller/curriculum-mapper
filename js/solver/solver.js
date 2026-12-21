/**
 * Optimization Engine.
 * Integrates Google OR-Tools (CP-SAT WASM) to construct and solve
 * a constraint programming model for optimal schedule paths.
 */

import { CpModel, CpSolver, CpSolverSolutionCallback, LinearExpr, setWorkerBridgeEnabled } from 'or-tools-wasm/cp-sat';

setWorkerBridgeEnabled(true);

class TopScheduleCollector extends CpSolverSolutionCallback {
    constructor(takes, courses, numTerms, limit) {
        super();
        this.takes = takes;
        this.courses = courses;
        this.numTerms = numTerms;
        this.limit = limit;
        this.solutions = [];
    }

    onSolutionCallback() {
        if (this.limit && this.solutions.length >= this.limit) return;

        const schedule = {};
        for (let t = 0; t < this.numTerms; t++) {
            const termCourses = [];
            for (const c of this.courses) {
                if (this.value(this.takes[c][t]) === 1) termCourses.push(c);
            }
            if (termCourses.length > 0) schedule[t] = termCourses;
        }
        this.solutions.push(schedule);
    }
}

export async function generateOptimalSchedule(parsedData, config) {
    const largeNumber = 100_000_000;

    const { minCredits = 1, maxCredits = 20, maxTerms = null, maxResults = 5, maxTime = 5 } = config;
    const {
        allCourses: courses,
        availability,
        coursePrereqs: prereqs,
        courseCoreqs: coreqs,
        whitelist,
        courseCredits: credits,
        tags,
        courseTags,
        lockedTerms = [],
        lockedCourses = [],
        timeConflicts = {}
    } = parsedData;
    const numTerms = maxTerms !== null ? Math.min(parsedData.numTerms, maxTerms) : parsedData.numTerms;

    const lockedTermSet = new Set(lockedTerms);
    const lockedInstanceSet = new Set();

    // Collect all effectively locked (course, termIdx) pairs
    for (const c of courses) {
        for (const t of availability[c]) {
            if (lockedTermSet.has(t)) {
                if (t >= numTerms) return { schedules: [], score: 0, status: 'INFEASIBLE' };
                lockedInstanceSet.add(`${c}::${t}`);
            }
        }
    }
    for (const { courseId, termIdx } of lockedCourses) {
        if (termIdx >= numTerms) return { schedules: [], score: 0, status: 'INFEASIBLE' };
        if (courses.includes(courseId) && availability[courseId]?.includes(termIdx)) {
            lockedInstanceSet.add(`${courseId}::${termIdx}`);
        }
    }

    function buildModelStructure() {
        const model = new CpModel();
        const takes = {};
        const isTaken = {};

        // 1. Core Variables & Hard Constraints
        for (const c of courses) {
            takes[c] = {};
            const termVars = [];
            for (let t = 0; t < numTerms; t++) {
                takes[c][t] = model.newBoolVar(`takes_${c}_t${t}`);
                termVars.push(takes[c][t]);
            }

            isTaken[c] = model.newBoolVar(`isTaken_${c}`);

            if (termVars.length > 0) {
                model.addMaxEquality(isTaken[c], termVars);
            } else {
                model.add(isTaken[c].eq(0));
            }

            // Ensures course is taken at most once
            model.addAtMostOne(termVars);

            for (let t = 0; t < numTerms; t++) {
                if (!availability[c].includes(t)) {
                    model.add(takes[c][t].eq(0));
                } else if (lockedInstanceSet.has(`${c}::${t}`)) {
                    model.add(takes[c][t].eq(1));
                }
            }
        }

        // 2. Credit Limits (locked terms are exempt)
        for (let t = 0; t < numTerms; t++) {
            if (lockedTermSet.has(t)) continue;

            const isActiveTerm = model.newBoolVar(`active_term_${t}`);
            const termVars = courses.map(c => takes[c][t]);
            const termCoeffs = courses.map(c => credits[c]);

            model.addLinearConstraint(LinearExpr.weightedSum([...termVars, isActiveTerm], [...termCoeffs, -minCredits]), 0, largeNumber);
            model.addLinearConstraint(LinearExpr.weightedSum([...termVars, isActiveTerm], [...termCoeffs, -maxCredits]), -largeNumber, 0);
        }

        // 3. Prerequisite Chains (bypassed per locked instance)
        for (const [course, reqList] of Object.entries(prereqs)) {
            if (!courses.includes(course)) continue;
            for (const req of reqList) {
                if (whitelist.has(req)) continue;
                if (!courses.includes(req)) continue;

                for (let tCourse = 0; tCourse < numTerms; tCourse++) {
                    if (lockedInstanceSet.has(`${course}::${tCourse}`)) continue;
                    model.addImplication(takes[course][tCourse], isTaken[req]);
                    for (let tReq = tCourse; tReq < numTerms; tReq++) {
                        model.addImplication(takes[course][tCourse], takes[req][tReq].not());
                    }
                }
            }
        }

        // 4. Corequisite / Concurrent Chains (bypassed per locked instance)
        for (const [course, reqList] of Object.entries(coreqs)) {
            if (!courses.includes(course)) continue;
            for (const req of reqList) {
                if (whitelist.has(req)) continue;
                if (!courses.includes(req)) continue;

                for (let tCourse = 0; tCourse < numTerms; tCourse++) {
                    if (lockedInstanceSet.has(`${course}::${tCourse}`)) continue;
                    model.addImplication(takes[course][tCourse], isTaken[req]);
                    for (let tReq = tCourse + 1; tReq < numTerms; tReq++) {
                        model.addImplication(takes[course][tCourse], takes[req][tReq].not());
                    }
                }
            }
        }

        // 5. Intra-Term Time Conflicts (bypassed when both instances are locked)
        for (let t = 0; t < numTerms; t++) {
            const conflicts = timeConflicts[t] || [];
            for (const [c1, c2] of conflicts) {
                if (!takes[c1]?.[t] || !takes[c2]?.[t]) continue;
                if (lockedInstanceSet.has(`${c1}::${t}`) && lockedInstanceSet.has(`${c2}::${t}`)) continue;
                model.addAtMostOne([takes[c1][t], takes[c2][t]]);
            }
        }

        // 6. Dynamic Tag Constraints
        const objVars = [];
        const objCoeffs = [];

        for (const tag of tags) {
            if (!tag.constraints) continue;

            const { type, metric, min, max, weight } = tag.constraints;
            const taggedCourses = courses.filter(c => courseTags[c].includes(tag.id));
            if (taggedCourses.length === 0) continue;

            const vars = taggedCourses.map(c => isTaken[c]);
            const coeffMapping = taggedCourses.map(c => metric === 'credits' ? credits[c] : 1);

            if (type === 'mandatory-all') {
                taggedCourses.forEach(c => {
                    model.add(isTaken[c].eq(1));
                });
            }
            else if (type === 'mandatory-custom') {
                const lowerBound = min !== undefined && min !== '' ? parseInt(min) : 0;
                const parsedMax = parseInt(max);
                const upperBound = isNaN(parsedMax) ? largeNumber : parsedMax;
                model.addLinearConstraint(LinearExpr.weightedSum(vars, coeffMapping), lowerBound, upperBound);
            }
            else if (type === 'optional') {
                const tagWeight = parseInt(weight) || 5;
                vars.forEach((v, idx) => {
                    objVars.push(v);
                    objCoeffs.push(coeffMapping[idx] * tagWeight);
                });
            }
        }

        const objectiveExpr = LinearExpr.weightedSum(objVars, objCoeffs);
        return { model, takes, objectiveExpr };
    }

    const pass1 = buildModelStructure();
    pass1.model.maximize(pass1.objectiveExpr);

    const solver1 = new CpSolver();
    solver1.parameters.maxTimeInSeconds = maxTime;

    const status1 = await solver1.solve(pass1.model);
    const statusString = solver1.statusName(status1);

    if (statusString !== 'OPTIMAL' && statusString !== 'FEASIBLE') {
        return { schedules: [], score: 0, status: statusString };
    }

    const bestScore = solver1.objectiveValue();
    const pass2 = buildModelStructure();
    pass2.model.addLinearConstraint(pass2.objectiveExpr, bestScore, bestScore);

    const solver2 = new CpSolver();
    solver2.parameters.maxTimeInSeconds = maxTime;
    solver2.parameters.enumerateAllSolutions = true;

    const collector = new TopScheduleCollector(pass2.takes, courses, numTerms, maxResults);
    await solver2.solve(pass2.model, collector);

    return { schedules: collector.solutions, score: bestScore, status: statusString };
}