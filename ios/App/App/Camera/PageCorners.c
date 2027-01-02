// PageCorners.c: the page-corner model and the page finder, run by ONNX Runtime (PageCorners.h).

#include "PageCorners.h"
#include "../Outline/Outline.h"
#include <math.h>
#include <onnxruntime/onnxruntime_c_api.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CORES 2

struct PageCorners {
    const OrtApi *ort;
    OrtEnv *environment;
    OrtSession *session;
    OrtMemoryInfo *memory;
    OrtValue *input;          // lies over `picture`
    char *input_name;
    float picture[3 * FRAME_MODEL * FRAME_MODEL];
};

// Whether a step went well; what went wrong is written into `problem`, if there is one.
static bool well(const OrtApi *ort, OrtStatus *status, char *problem, int room) {
    if (!status) return true;
    if (problem) snprintf(problem, (size_t) room, "%s", ort->GetErrorMessage(status));
    ort->ReleaseStatus(status);
    return false;
}

static bool read_model(PageCorners *m, const char *model_file, char *problem, int room) {
    const OrtApi *ort = m->ort;
    OrtSessionOptions *options = NULL;
    OrtAllocator *allocator = NULL;
    const int64_t shape[4] = { 1, FRAME_MODEL, FRAME_MODEL, 3 };
    bool read = well(ort, ort->CreateEnv(ORT_LOGGING_LEVEL_WARNING, "page corners", &m->environment), problem, room)
        && well(ort, ort->CreateSessionOptions(&options), problem, room)
        && well(ort, ort->SetIntraOpNumThreads(options, CORES), problem, room)
        // Between looks its threads sleep instead of standing ready, so that cleaning can have the cores.
        && well(ort, ort->AddSessionConfigEntry(options, "session.intra_op.allow_spinning", "0"), problem, room)
        && well(ort, ort->CreateSession(m->environment, model_file, options, &m->session), problem, room)
        && well(ort, ort->GetAllocatorWithDefaultOptions(&allocator), problem, room)
        && well(ort, ort->SessionGetInputName(m->session, 0, allocator, &m->input_name), problem, room)
        && well(ort, ort->CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &m->memory), problem, room)
        && well(ort, ort->CreateTensorWithDataAsOrtValue(m->memory, m->picture, sizeof m->picture, shape, 4, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &m->input), problem, room);
    if (options) ort->ReleaseSessionOptions(options);
    return read;
}

PageCorners *page_corners_new(const char *model_file, char *problem, int room) {
    PageCorners *m = calloc(1, sizeof *m);
    m->ort = OrtGetApiBase()->GetApi(ORT_API_VERSION);
    if (m->ort && read_model(m, model_file, problem, room)) return m;
    if (!m->ort) snprintf(problem, (size_t) room, "ONNX Runtime is older than the app expects.");
    page_corners_free(m);
    return NULL;
}

void page_corners_free(PageCorners *m) {
    if (!m) return;
    const OrtApi *ort = m->ort;
    OrtAllocator *allocator = NULL;
    if (m->input) ort->ReleaseValue(m->input);
    if (m->memory) ort->ReleaseMemoryInfo(m->memory);
    if (m->input_name && well(ort, ort->GetAllocatorWithDefaultOptions(&allocator), NULL, 0)) well(ort, ort->AllocatorFree(allocator, m->input_name), NULL, 0);
    if (m->session) ort->ReleaseSession(m->session);
    if (m->environment) ort->ReleaseEnv(m->environment);
    free(m);
}

float *page_corners_picture(PageCorners *model) { return model->picture; }

bool page_corners_look(PageCorners *m, float *corners, float *sure) {
    const OrtApi *ort = m->ort;
    const char *inputs[1] = { m->input_name }, *names[2] = { "coords", "score_logit" };
    const OrtValue *given[1] = { m->input };
    OrtValue *answers[2] = { NULL, NULL };
    float *found = NULL, *score = NULL;
    bool looked = well(ort, ort->Run(m->session, NULL, inputs, given, 1, names, 2, answers), NULL, 0)
        && well(ort, ort->GetTensorMutableData(answers[0], (void **) &found), NULL, 0)
        && well(ort, ort->GetTensorMutableData(answers[1], (void **) &score), NULL, 0);
    if (looked) {
        memcpy(corners, found, 8 * sizeof(float));
        *sure = 1 / (1 + expf(-score[0]));
    }
    for (int k = 0; k < 2; k++) if (answers[k]) ort->ReleaseValue(answers[k]);
    return looked;
}

bool page_finder_look(PageCorners *m, float *answer) {
    const OrtApi *ort = m->ort;
    const char *inputs[1] = { m->input_name }, *names[1] = { "page" };
    const OrtValue *given[1] = { m->input };
    OrtValue *page = NULL;
    float *places = NULL;
    bool looked = well(ort, ort->Run(m->session, NULL, inputs, given, 1, names, 1, &page), NULL, 0)
        && well(ort, ort->GetTensorMutableData(page, (void **) &places), NULL, 0);
    if (looked) memcpy(answer, places, PAGE_PLACES * PAGE_PLACES * sizeof(float));
    if (page) ort->ReleaseValue(page);
    return looked;
}
