/**
 * Relational Validation Engine.
 * Executes graph traversals across prerequisite and corequisite arrays to
 * map dependencies and calculate timing, missing, and meeting-time conflict errors.
 */

import { State } from './state.js';
import { Utils } from './utils.js';

export const HoverEngine = {
    getValidInstances(courseId) {
        const indices = [];
        State.terms.forEach((term, idx) => {
            if (State.isCourseActive(courseId, term.id)) {
                indices.push(idx);
            }
        });
        return indices;
    },

    analyze(hoverCid, hoverTid) {
        const highlights = {};
        const status = { hasTempError: false, hasMissError: false, hasTimeConflict: false };
        const hoverTermIdx = State.terms.findIndex(t => t.id === hoverTid);

        if (hoverTermIdx === -1 || !State.getCourse(hoverCid)) return { highlights, status };

        this._markDuplicates(hoverCid, hoverTermIdx, highlights);
        this._markTimeConflicts(hoverCid, hoverTid, highlights, status);
        this._tracePrerequisites(hoverCid, hoverTermIdx, highlights, status);
        this._tracePostrequisites(hoverCid, hoverTermIdx, highlights);

        return { highlights, status };
    },

    _setHighlight(highlights, key, semanticStatus) {
        const priority = { 'errorTemp': 5, 'immediatePrereq': 4, 'corequisite': 3, 'postrequisite': 2, 'secondaryPrereq': 1 };
        if (!highlights[key] || priority[semanticStatus] > priority[highlights[key]]) {
            highlights[key] = semanticStatus;
        }
    },

    _markDuplicates(hoverCid, hoverTermIdx, highlights) {
        this.getValidInstances(hoverCid).forEach(tIdx => {
            if (tIdx !== hoverTermIdx) {
                this._setHighlight(highlights, `${hoverCid}::${State.terms[tIdx].id}`, 'errorTemp');
            }
        });
    },

    _markTimeConflicts(hoverCid, hoverTid, highlights, status) {
        const hoverMeetings = State.getOfferingMeetings(hoverCid, hoverTid);
        if (hoverMeetings.length === 0) return;

        const isHoverLocked = State.isEffectivelyLocked(hoverCid, hoverTid);
        const activeInTerm = State.getActiveCoursesInTerm(hoverTid);

        for (const otherCid of activeInTerm) {
            if (otherCid === hoverCid) continue;
            if (isHoverLocked && State.isEffectivelyLocked(otherCid, hoverTid)) continue;

            const otherMeetings = State.getOfferingMeetings(otherCid, hoverTid);
            if (Utils.meetingsOverlap(hoverMeetings, otherMeetings)) {
                this._setHighlight(highlights, `${otherCid}::${hoverTid}`, 'errorTemp');
                status.hasTimeConflict = true;
            }
        }
    },

    _tracePrerequisites(hoverCid, hoverTermIdx, highlights, status) {
        const preQueue = [{ cid: hoverCid, termIdx: hoverTermIdx, depth: 1 }];
        const preVisited = new Set([hoverCid]);

        while (preQueue.length > 0) {
            const curr = preQueue.shift();
            const cData = State.getCourse(curr.cid);
            if (!cData) continue;

            const currTermId = State.terms[curr.termIdx].id;
            const isCurrLocked = State.isEffectivelyLocked(curr.cid, currTermId);

            const activePrereqs = cData.prereqs.filter(req => !State.whitelist.includes(req));
            activePrereqs.forEach(reqId => {
                const instances = this.getValidInstances(reqId);
                if (instances.length === 0) {
                    if (curr.cid === hoverCid && !isCurrLocked) status.hasMissError = true;
                } else {
                    const validInstances = instances.filter(tIdx => tIdx < curr.termIdx);
                    const invalidInstances = instances.filter(tIdx => tIdx >= curr.termIdx);

                    if (!isCurrLocked) {
                        invalidInstances.forEach(tIdx => this._setHighlight(highlights, `${reqId}::${State.terms[tIdx].id}`, 'errorTemp'));
                    }

                    if (validInstances.length === 0) {
                        if (curr.cid === hoverCid && !isCurrLocked) status.hasTempError = true;
                    } else {
                        validInstances.forEach(tIdx => {
                            const hlSemantic = curr.depth === 1 ? 'immediatePrereq' : 'secondaryPrereq';
                            this._setHighlight(highlights, `${reqId}::${State.terms[tIdx].id}`, hlSemantic);
                        });
                        if (!preVisited.has(reqId)) {
                            preVisited.add(reqId);
                            preQueue.push({ cid: reqId, termIdx: Math.max(...validInstances), depth: curr.depth + 1 });
                        }
                    }
                }
            });

            if (curr.cid === hoverCid) {
                const activeCoreqs = cData.coreqs.filter(req => !State.whitelist.includes(req));
                activeCoreqs.forEach(reqId => {
                    const instances = this.getValidInstances(reqId);
                    if (instances.length === 0) {
                        if (!isCurrLocked) status.hasMissError = true;
                    } else {
                        const validCo = instances.filter(tIdx => tIdx <= curr.termIdx);
                        const invalidCo = instances.filter(tIdx => tIdx > curr.termIdx);

                        if (!isCurrLocked) {
                            invalidCo.forEach(tIdx => this._setHighlight(highlights, `${reqId}::${State.terms[tIdx].id}`, 'errorTemp'));
                        }

                        if (validCo.length === 0) {
                            if (!isCurrLocked) status.hasTempError = true;
                        } else {
                            validCo.forEach(tIdx => this._setHighlight(highlights, `${reqId}::${State.terms[tIdx].id}`, 'corequisite'));
                            if (!preVisited.has(reqId)) {
                                preVisited.add(reqId);
                                preQueue.push({ cid: reqId, termIdx: Math.max(...validCo), depth: curr.depth + 1 });
                            }
                        }
                    }
                });
            }
        }
    },

    _tracePostrequisites(hoverCid, hoverTermIdx, highlights) {
        const postQueue = [{ cid: hoverCid, termIdx: hoverTermIdx }];
        const postVisited = new Set([hoverCid]);

        while (postQueue.length > 0) {
            const curr = postQueue.shift();

            State.courses.forEach(potentialPost => {
                const isPrereq = potentialPost.prereqs.includes(curr.cid);
                const isCoreq = potentialPost.coreqs.includes(curr.cid);

                if (isPrereq || isCoreq) {
                    const instances = this.getValidInstances(potentialPost.id);
                    const validInstances = instances.filter(tIdx => isCoreq ? tIdx >= curr.termIdx : tIdx > curr.termIdx);
                    const invalidInstances = instances.filter(tIdx => isCoreq ? tIdx < curr.termIdx : tIdx <= curr.termIdx);

                    invalidInstances.forEach(tIdx => {
                        const targetTermId = State.terms[tIdx].id;
                        if (!State.isEffectivelyLocked(potentialPost.id, targetTermId)) {
                            this._setHighlight(highlights, `${potentialPost.id}::${targetTermId}`, 'errorTemp');
                        }
                    });
                    validInstances.forEach(tIdx => this._setHighlight(highlights, `${potentialPost.id}::${State.terms[tIdx].id}`, 'postrequisite'));

                    if (!postVisited.has(potentialPost.id) && validInstances.length > 0) {
                        postVisited.add(potentialPost.id);
                        postQueue.push({ cid: potentialPost.id, termIdx: Math.min(...validInstances) });
                    }
                }
            });
        }
    }
};