// Flattener.c: the page-flattening model, run by ONNX Runtime (Flattener.h).

#include "Flattener.h"
#include <onnxruntime/onnxruntime_c_api.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct Flattener {
    const OrtApi *ort;
    OrtEnv *environment;
    OrtSession *session;
    OrtMemoryInfo *memory;
    OrtAllocator *allocator;
    char *input_name, *output_name;
    float mirrored[FLATTENER_PICTURE];
};

// Whether a step went well; what went wrong is written into `problem`.
static bool went_well(const OrtApi *ort, OrtStatus *status, char *problem, int room) {
    if (!status) return true;
    snprintf(problem, (size_t) room, "%s", ort->GetErrorMessage(status));
    ort->ReleaseStatus(status);
    return false;
}

Flattener *flattener_new(const char *model_file, int cores, char *problem, int room) {
    Flattener *f = calloc(1, sizeof *f);
    const OrtApi *ort = f->ort = OrtGetApiBase()->GetApi(ORT_API_VERSION);
    OrtSessionOptions *options = NULL;
    if (!ort) {
        snprintf(problem, (size_t) room, "ONNX Runtime is older than the app expects.");
        flattener_free(f);
        return NULL;
    }
    bool ready = went_well(ort, ort->CreateEnv(ORT_LOGGING_LEVEL_WARNING, "flattener", &f->environment), problem, room)
        && went_well(ort, ort->CreateSessionOptions(&options), problem, room)
        && went_well(ort, ort->SetIntraOpNumThreads(options, cores), problem, room)
        && went_well(ort, ort->CreateSession(f->environment, model_file, options, &f->session), problem, room)
        && went_well(ort, ort->GetAllocatorWithDefaultOptions(&f->allocator), problem, room)
        && went_well(ort, ort->SessionGetInputName(f->session, 0, f->allocator, &f->input_name), problem, room)
        && went_well(ort, ort->SessionGetOutputName(f->session, 0, f->allocator, &f->output_name), problem, room)
        && went_well(ort, ort->CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &f->memory), problem, room);
    if (options) ort->ReleaseSessionOptions(options);
    if (ready) return f;
    flattener_free(f);
    return NULL;
}

static void forget_name(const Flattener *f, char *name) {
    OrtStatus *status = name ? f->ort->AllocatorFree(f->allocator, name) : NULL;
    if (status) f->ort->ReleaseStatus(status);
}

void flattener_free(Flattener *f) {
    if (!f) return;
    if (f->memory) f->ort->ReleaseMemoryInfo(f->memory);
    forget_name(f, f->input_name);
    forget_name(f, f->output_name);
    if (f->session) f->ort->ReleaseSession(f->session);
    if (f->environment) f->ort->ReleaseEnv(f->environment);
    free(f);
}

static bool look_once(const Flattener *f, const float *picture, float *answer, char *problem, int room) {
    const OrtApi *ort = f->ort;
    const int64_t shape[4] = { 1, 3, FLATTENER_HIGH, FLATTENER_WIDE };
    const char *inputs[1] = { f->input_name }, *outputs[1] = { f->output_name };
    OrtValue *given = NULL, *answered = NULL;
    OrtTensorTypeAndShapeInfo *info = NULL;
    float *numbers = NULL;
    size_t count = 0;
    // (the model only reads the picture)
    bool looked = went_well(ort, ort->CreateTensorWithDataAsOrtValue(f->memory, (void *) picture, FLATTENER_PICTURE * sizeof(float), shape, 4, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &given), problem, room)
        && went_well(ort, ort->Run(f->session, NULL, inputs, (const OrtValue *const *) &given, 1, outputs, 1, &answered), problem, room)
        && went_well(ort, ort->GetTensorTypeAndShape(answered, &info), problem, room)
        && went_well(ort, ort->GetTensorShapeElementCount(info, &count), problem, room)
        && went_well(ort, ort->GetTensorMutableData(answered, (void **) &numbers), problem, room);
    if (looked && count != FLATTENER_ANSWER) {
        snprintf(problem, (size_t) room, "the model answered %zu numbers", count);
        looked = false;
    }
    if (looked) memcpy(answer, numbers, FLATTENER_ANSWER * sizeof *answer);
    if (info) ort->ReleaseTensorTypeAndShapeInfo(info);
    if (answered) ort->ReleaseValue(answered);
    if (given) ort->ReleaseValue(given);
    return looked;
}

bool flattener_look(Flattener *f, const float *picture, float *answers, char *problem, int room) {
    for (int row = 0; row < FLATTENER_PICTURE; row += FLATTENER_WIDE) {
        for (int x = 0; x < FLATTENER_WIDE; x++) f->mirrored[row + x] = picture[row + FLATTENER_WIDE - 1 - x];
    }
    return look_once(f, picture, answers, problem, room) && look_once(f, f->mirrored, answers + FLATTENER_ANSWER, problem, room);
}
