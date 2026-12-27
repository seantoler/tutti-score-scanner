# flattener-for-graphics-chip.py: makes the flattening model's other form, for a phone's graphics chip, and compares the two.
#
# app/models/flattener-dewarp.onnx  →  android/app/src/main/assets/models/flattener-dewarp-half.tflite
# The same model in the form Google's LiteRT reads, its numbers half as long (16 bits), as graphics chips use. Only needed again
# if the model itself changes. Made on Dec 27, 2026 with Python 3.13, onnx2tf 2.6.9 and ai-edge-quantizer 0.10.1 (ai-edge-litert 2.3.0):
#
#   pip install onnx2tf==2.6.9 onnxruntime pillow && pip install ai-edge-quantizer==0.10.1
#   python tools/flattener-for-graphics-chip.py photo.jpg [more.jpg ...]     (the photos: to compare the answers on)

import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
from ai_edge_litert.interpreter import Interpreter
from ai_edge_quantizer import qtyping, quantizer
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / 'app/models/flattener-dewarp.onnx'
MADE = ROOT / 'android/app/src/main/assets/models/flattener-dewarp-half.tflite'
WIDTH, HEIGHT = 488, 712


# The model's one PRelu has a single slope for all its channels, which is what a LeakyRelu is: the same numbers come out. Left as
# a PRelu, that place came out in an order of the numbers that graphics chips can't work in ("Some ops are not accelerated").
def with_a_plain_leak(model):
    nodes, numbers = model.graph.node, {each.name: onnx.numpy_helper.to_array(each) for each in model.graph.initializer}
    place, = [at for at, node in enumerate(nodes) if node.op_type == 'PRelu']
    leaky = nodes[place]
    slope = numbers[leaky.input[1]].item()   # (fails if there is ever more than one)
    nodes.remove(leaky)
    nodes.insert(place, onnx.helper.make_node('LeakyRelu', leaky.input[:1], leaky.output, name=leaky.name, alpha=slope))
    return model


def make():
    with tempfile.TemporaryDirectory() as folder:
        # (-kat image: the picture goes in as it does today, red, green and blue one after the other)
        # (on a copy: onnx2tf writes its tidied model over the file it is given)
        copy = Path(folder) / MODEL.name
        onnx.save(with_a_plain_leak(onnx.load(MODEL)), copy)
        subprocess.run(['onnx2tf', '-i', str(copy), '-o', folder, '-kat', 'image'], check=True, stdout=subprocess.DEVNULL)
        halved = quantizer.Quantizer(str(Path(folder) / 'flattener-dewarp_float32.tflite'))
        halved.update_quantization_recipe(
            regex='.*', operation_name=qtyping.TFLOperationName.ALL_SUPPORTED, algorithm_key='float_casting',
            op_config=qtyping.OpQuantizationConfig(
                weight_tensor_config=qtyping.TensorQuantizationConfig(num_bits=16, dtype=qtyping.TensorDataType.FLOAT),
                compute_precision=qtyping.ComputePrecision.FLOAT))
        MADE.parent.mkdir(parents=True, exist_ok=True)
        halved.quantize().export_model(str(MADE), overwrite=True)


def compare(photos):
    first = onnxruntime.InferenceSession(str(MODEL))
    second = Interpreter(str(MADE))
    second.allocate_tensors()
    goes_in, comes_out = second.get_input_details()[0]['index'], second.get_output_details()[0]['index']
    for photo in photos:
        picture = ImageOps.exif_transpose(Image.open(photo)).convert('RGB').resize((WIDTH, HEIGHT))
        numbers = (np.asarray(picture, np.float32) / 255).transpose(2, 0, 1)[None]
        second.set_tensor(goes_in, numbers)
        second.invoke()
        apart = np.abs(first.run(None, {'image': numbers})[0] - second.get_tensor(comes_out).transpose(0, 3, 1, 2))
        pixels = apart * np.array([WIDTH, HEIGHT]).reshape(1, 2, 1, 1) / 2
        print(f'{photo}: at most {pixels.max():.3f} pixel of the small picture apart, {pixels.mean():.4f} as a rule')


make()
compare(sys.argv[1:])
