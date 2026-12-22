/**
 * Orchestrates the optimization pipeline. Gathers configuration parameters, executes
 * the WASM solver, handles error states, and passes results to the UI.
 */

import { State } from '../state.js';
import { parseCurriculumState } from '../solver/preparser.js';
import { generateOptimalSchedule } from '../solver/solver.js';
import { processGeneratedSchedules } from '../solver/postprocessing.js';
import { UIModals } from '../ui/ui-modals.js';
import { UIRenderer } from '../ui/ui-renderer.js';

export const GeneratorController = {
    _clearGeneratedPreviewPointers() {
        const hadGeneratedPin = State.pinnedScheduleId && !State.schedules.some(s => s.id === State.pinnedScheduleId);
        if (hadGeneratedPin) State.pinnedScheduleId = null;
        if (State.hoveredScheduleId && !State.schedules.some(s => s.id === State.hoveredScheduleId)) {
            State.hoveredScheduleId = null;
        }
        return hadGeneratedPin;
    },

    async generateSchedule(bypass = false) {
        const execute = async () => {
            const config = UIRenderer.getGeneratorConfig();

            UIRenderer.setGeneratorLoading(true);
            UIRenderer.setGeneratorSummary('Initializing solver...');
            const startTime = performance.now();

            try {
                const parsedData = parseCurriculumState(State);
                const result = await generateOptimalSchedule(parsedData, config);
                const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);

                const hadGeneratedPin = this._clearGeneratedPreviewPointers();

                if (result.schedules && result.schedules.length > 0) {
                    const processedData = processGeneratedSchedules(result.schedules, parsedData);
                    const batchTs = Date.now();
                    const activeSched = State.activeSchedule;

                    State.generatedSchedules = processedData.namedSchedules.map((item, optionIdx) => {
                        const terms = {};
                        Object.entries(item.schedule).forEach(([tIdx, cIds]) => {
                            const termId = parsedData.termIds[parseInt(tIdx, 10)];
                            if (termId && cIds.length > 0) {
                                terms[termId] = { active: [...cIds] };
                            }
                        });

                        // Inherit term and card lock metadata from the active schedule
                        State.terms.forEach(term => {
                            const srcBucket = activeSched?.terms?.[term.id];
                            if (!srcBucket) return;
                            if (srcBucket.locked) {
                                (terms[term.id] ??= {}).locked = true;
                            }
                            if (srcBucket.lockedCourses?.length) {
                                (terms[term.id] ??= {}).lockedCourses = [...srcBucket.lockedCourses];
                            }
                        });

                        return {
                            id: `gen-sched-${batchTs}-${optionIdx}`,
                            name: item.name,
                            terms,
                            totalCredits: item.totalCredits,
                            maxTermLoad: item.maxTermLoad,
                            sortedTermLoadsDesc: item.sortedTermLoadsDesc,
                            sortedTermLoadsAsc: item.sortedTermLoadsAsc
                        };
                    });

                    UIRenderer.setGeneratorSummary(`Found ${result.schedules.length} schedule(s) with score ${result.score} in ${elapsed}s`);
                    UIRenderer.renderGeneratedSchedules();
                    if (hadGeneratedPin) UIRenderer.renderTable();
                } else {
                    State.generatedSchedules = [];
                    const statusCode = result.status || 'UNKNOWN';
                    UIRenderer.setGeneratorSummary(`No schedules found (${statusCode}) in ${elapsed}s`, true);
                    UIRenderer.renderGeneratedSchedules();
                    UIRenderer.injectGeneratorError(statusCode, false);
                    if (hadGeneratedPin) UIRenderer.renderTable();
                }
            } catch (error) {
                console.error("Solver Error:", error);
                const hadGeneratedPin = this._clearGeneratedPreviewPointers();
                State.generatedSchedules = [];
                UIRenderer.setGeneratorSummary('Solver encountered a fatal error.', true);
                UIRenderer.renderGeneratedSchedules();
                UIRenderer.injectGeneratorError(null, true, error.message);
                if (hadGeneratedPin) UIRenderer.renderTable();
            } finally {
                UIRenderer.setGeneratorLoading(false);
            }
        };

        const hasExistingResults = State.generatedSchedules.length > 0;
        if (hasExistingResults && !bypass) {
            UIModals.showConfirm("Overwrite Results", "Generating new schedules will discard your current optimal results. Proceed?", execute);
        } else {
            execute();
        }
    },

    clearGenerated(bypass = false) {
        const execute = () => {
            this._clearGeneratedPreviewPointers();
            State.generatedSchedules = [];

            UIRenderer.setGeneratorSummary('');
            UIRenderer.renderGeneratedSchedules();
            UIRenderer.renderTable();
        };
        if (bypass) execute();
        else UIModals.showConfirm("Clear Results", "Are you sure you want to discard all generated schedules?", execute);
    },

    applyGeneratorFilters() {
        UIRenderer.renderGeneratedSchedules();
    }
};