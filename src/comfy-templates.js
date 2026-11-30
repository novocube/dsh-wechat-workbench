// 文生图工作流模板（ComfyUI API 格式的图）。
// 与 @novocube/dsh-media-workbench 的 templates.js 同一套（MIT 协议，同源移植，仅保留文生图）：
// 图取自 comfyui-k8s 仓库里实测过的工作流（workflows/image、scripts/h3_image.py）。

export const IMAGE_ASPECTS = {
  '1:1': [1024, 1024], '4:3': [1184, 896], '3:4': [896, 1184], '3:2': [1216, 832],
  '2:3': [832, 1216], '16:9': [1344, 768], '9:16': [768, 1344], '21:9': [1536, 640],
};

const H3_ASPECTS = {
  '1:1': '1:1 (Square)', '2:3': '2:3 (Portrait Photo)', '3:2': '3:2 (Photo)', '3:4': '3:4 (Portrait Standard)',
  '4:3': '4:3 (Standard)', '9:16': '9:16 (Portrait Widescreen)', '16:9': '16:9 (Widescreen)', '21:9': '21:9 (Ultrawide)',
};

function clampInt(value, min, max, def) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function qwenLoaders(unet) {
  return {
    1: { class_type: 'UNETLoader', inputs: { unet_name: unet, weight_dtype: 'default' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen3vl_8b_bf16.safetensors', type: 'qwen_image', device: 'default' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_2.1_vae_bf16.safetensors' } },
  };
}

function turboSampler(g, model, cond, latent, seed) {
  g.lora = { class_type: 'ViggleTurboLora', inputs: { model, lora_name: 'Qwen-Image-2.1-viggle-turbo-v0.2.1-6step-lora-r256.safetensors', strength: 1.0 } };
  g.guider = { class_type: 'BasicGuider', inputs: { model: ['lora', 0], conditioning: cond } };
  g.noise = { class_type: 'RandomNoise', inputs: { noise_seed: seed } };
  g.sampler = { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } };
  g.sigmas = { class_type: 'ViggleTurboSigmas', inputs: { latent, nodes: '1.0, 0.9375, 0.875, 0.75, 0.5, 0.25' } };
  g.ks = { class_type: 'SamplerCustomAdvanced', inputs: { noise: ['noise', 0], guider: ['guider', 0], sampler: ['sampler', 0], sigmas: ['sigmas', 0], latent_image: latent } };
  return ['ks', 0];
}

function saveImage(g, samples, prefix) {
  g.dec = { class_type: 'VAEDecode', inputs: { samples, vae: ['3', 0] } };
  g.save = { class_type: 'SaveImage', inputs: { images: ['dec', 0], filename_prefix: prefix } };
}

export const IMAGE_TEMPLATES = {
  'qwen21-turbo': {
    id: 'qwen21-turbo',
    kind: 'qwen',
    label: 'Qwen-Image 2.1 Turbo',
    desc: '6 步蒸馏，空闲时约 3 秒一张。日常出图首选，图中文字用引号括起来。',
    eta: 15,
    build({ prompt, aspect, seed, prefix }) {
      const [width, height] = IMAGE_ASPECTS[aspect] ?? IMAGE_ASPECTS['1:1'];
      const g = qwenLoaders('qwen_image_2.1_int8_convrot.safetensors');
      g[4] = { class_type: 'TextEncodeQwenImage21', inputs: { clip: ['2', 0], vae: ['3', 0], prompt, negative_prompt: '', resolution: 1024 } };
      g[5] = { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } };
      const out = turboSampler(g, ['1', 0], ['4', 0], ['5', 0], seed);
      saveImage(g, out, prefix);
      return g;
    },
  },
  qwen21: {
    id: 'qwen21',
    kind: 'qwen',
    label: 'Qwen-Image 2.1 精绘',
    desc: 'bf16 全步数（默认 25 步），细节更足，约 10–40 秒。',
    eta: 45,
    build({ prompt, aspect, seed, prefix, negative = '', steps = 25 }) {
      const [width, height] = IMAGE_ASPECTS[aspect] ?? IMAGE_ASPECTS['1:1'];
      const g = qwenLoaders('qwen_image_2.1_bf16.safetensors');
      g[4] = { class_type: 'TextEncodeQwenImage21', inputs: { clip: ['2', 0], vae: ['3', 0], prompt, negative_prompt: negative || '', resolution: 1024 } };
      g[5] = { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } };
      g[6] = { class_type: 'KSampler', inputs: { model: ['1', 0], positive: ['4', 0], negative: ['4', 1], latent_image: ['5', 0], seed, steps: clampInt(steps, 20, 50, 25), cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1 } };
      saveImage(g, ['6', 0], prefix);
      return g;
    },
  },
  'h3-image': {
    id: 'h3-image',
    kind: 'h3-image',
    label: 'MiniMax H3-Image',
    desc: '6 步无 CFG，中文招牌字准，支持 4K。',
    eta: 40,
    build({ prompt, aspect, seed, prefix }) {
      const g = {
        unet: { class_type: 'UNETLoader', inputs: { unet_name: 'minimax_h3_image_pruned_int8_convrot.safetensors', weight_dtype: 'default' } },
        clip: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors', type: 'minimax', device: 'default' } },
        vae: { class_type: 'VAELoader', inputs: { vae_name: 'minimax_h3_image_vae_fp16.safetensors' } },
        res: { class_type: 'ResolutionSelector', inputs: { aspect_ratio: H3_ASPECTS[aspect] ?? H3_ASPECTS['16:9'], megapixels: 4, multiple: 32 } },
        cond: { class_type: 'MiniMaxH3ImageConditioning', inputs: { clip: ['clip', 0], vae: ['vae', 0], prompt, width: ['res', 0], height: ['res', 1] } },
        neg: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['cond', 0] } },
        ks: { class_type: 'KSampler', inputs: { seed, steps: 6, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1, model: ['unet', 0], positive: ['cond', 0], negative: ['neg', 0], latent_image: ['cond', 1] } },
        dec: { class_type: 'VAEDecode', inputs: { samples: ['ks', 0], vae: ['vae', 0] } },
        save: { class_type: 'SaveImage', inputs: { images: ['dec', 0], filename_prefix: prefix } },
      };
      return g;
    },
  },
  'zimage-turbo': {
    id: 'zimage-turbo',
    kind: 'zimage',
    label: 'Z-Image Turbo',
    desc: '8 步蒸馏的轻量模型，风格偏写实。',
    eta: 30,
    build({ prompt, aspect, seed, prefix }) {
      const [width, height] = IMAGE_ASPECTS[aspect] ?? IMAGE_ASPECTS['1:1'];
      return {
        1: { class_type: 'UNETLoader', inputs: { unet_name: 'z_image_turbo_bf16.safetensors', weight_dtype: 'default' } },
        2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_3_4b.safetensors', type: 'qwen_image' } },
        3: { class_type: 'VAELoader', inputs: { vae_name: 'ae.safetensors' } },
        4: { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
        // auto_resize_images 必须显式给（API 提交缺它会 required_input_missing）
        5: { class_type: 'TextEncodeZImageOmni', inputs: { clip: ['2', 0], prompt, auto_resize_images: true } },
        6: { class_type: 'KSampler', inputs: { model: ['1', 0], positive: ['5', 0], negative: ['5', 0], latent_image: ['4', 0], seed, steps: 8, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1 } },
        7: { class_type: 'VAEDecode', inputs: { samples: ['6', 0], vae: ['3', 0] } },
        8: { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: prefix } },
      };
    },
  },
};

export const IMAGE_ENGINE_IDS = Object.keys(IMAGE_TEMPLATES);
