#!/usr/bin/env python3
"""Muse控制台 成员图片设置脚本（任务 131）。

成员头像 / 资料卡背景图由 Muse 团队配置，但不硬编码进应用代码：
准备任意一张图片，跑本脚本自动处理，再把产物存入应用数据库并与
角色关联。处理全自动、无需 AI 手动调整：

  1. 先按目标比例裁切（头像 1:1、背景 32:13），裁切焦点默认头像
     居中、背景 50%/30%（与资料卡 object-position 一致），可用
     --focus-x / --focus-y 微调（0..1）；
  2. 再缩放到最小需求尺寸（应用里最大显示像素 x2，高清屏不糊）：
     头像最大显示 80px（资料卡）-> 存 160x160；
     背景最大显示 512x208px（资料卡 max-w-lg x 208 高）-> 存 1024x416；
  3. 压成中等偏高质量 WebP（quality 82）。

规格的权威定义在 server/src/memberImages.ts，本脚本的数字须与之
保持一致；服务端 setMemberImage 动作会校验尺寸，不一致会直接拒绝。

用法：
  python3 ops/set-member-image.py avatar <图片> [--member-id 3] [--out 输出.webp]
  python3 ops/set-member-image.py cover  <图片> [--member-id 3] [--focus-y 0.3]
  python3 ops/set-member-image.py --self-test

依赖：Python 3 + Pillow（pip install Pillow），且 Pillow 需带 WebP 支持。

跑完后把产物交给应用动作入库关联角色（总经理/特助用 artifact 动作调用）：
  setMemberImage { memberId: <成员id>, kind: "avatar"|"cover",
                   file: { $file: "<产物路径>" } }
旧动作 setCeoAvatar / setCeoCover / setMemberCover / setAssistantAvatar
同样接受本脚本产物（同一校验、同一入库路径）。
SVG 不能直接处理（Pillow 不读 SVG）：先转成 PNG 再跑本脚本。
转图避坑（任务 131 返工实测）：带渐变（尤其 display-p3 写法）或
模糊滤镜/mask 的 SVG（如 Muse、Gemini 的 logo），cairosvg 会把
渐变渲染成黑色、把柔和渐变渲染成硬色块——须用能正确渲染的
转换器（如 resvg；Muse 的 logo 还需先去掉 stop 上的 style 属性
再转），转完务必肉眼核对颜色与原图一致再入库。把小图 logo
合成到画布时须等比放大到目标框（Pillow thumbnail 只缩小不
放大，会让 MiniMax、Fal 这类小原图标志明显变小）。
"""

import argparse
import os
import sys

# 与 server/src/memberImages.ts 的 MEMBER_IMAGE_SPECS 保持一致。
SPECS = {
    "avatar": {"width": 160, "height": 160, "quality": 82,
               "focus_x": 0.5, "focus_y": 0.5},
    "cover": {"width": 1024, "height": 416, "quality": 82,
              "focus_x": 0.5, "focus_y": 0.3},
}


def process(kind, src_path, out_path, focus_x=None, focus_y=None):
    """Crop to aspect ratio, resize to spec, encode WebP. Returns info dict."""
    try:
        from PIL import Image, ImageOps, features
    except ImportError:
        sys.exit("缺少 Pillow：请先 pip install Pillow")
    if not features.check("webp"):
        sys.exit("当前 Pillow 不支持 WebP 编码，请换带 WebP 的 Pillow 构建")

    spec = SPECS[kind]
    fx = spec["focus_x"] if focus_x is None else focus_x
    fy = spec["focus_y"] if focus_y is None else focus_y
    if not (0.0 <= fx <= 1.0 and 0.0 <= fy <= 1.0):
        sys.exit("--focus-x / --focus-y 须在 0..1 之间")

    if src_path.lower().endswith(".svg"):
        sys.exit("SVG 不能直接处理：请先转成 PNG（任意尺寸）再跑本脚本")

    with Image.open(src_path) as raw:
        img = ImageOps.exif_transpose(raw)
        src_size = img.size
        # Keep alpha when present (logos), otherwise plain RGB.
        img = img.convert("RGBA" if "A" in img.getbands() else "RGB")

        # 1) Crop to the target aspect ratio first (largest possible
        #    window, positioned by the focus point), so a 16:9 source
        #    becoming a 1:1 avatar is cropped, never stretched.
        target_ratio = spec["width"] / spec["height"]
        w, h = img.size
        if w / h > target_ratio:
            crop_w, crop_h = int(h * target_ratio), h
        else:
            crop_w, crop_h = w, int(w / target_ratio)
        left = min(max(int((w - crop_w) * fx), 0), w - crop_w)
        top = min(max(int((h - crop_h) * fy), 0), h - crop_h)
        img = img.crop((left, top, left + crop_w, top + crop_h))
        cropped_size = img.size

        # 2) Resize to the exact spec size (minimum needed), then
        # 3) encode medium-high-quality WebP.
        if img.size != (spec["width"], spec["height"]):
            img = img.resize((spec["width"], spec["height"]), Image.LANCZOS)
        img.save(out_path, "WEBP", quality=spec["quality"], method=6)

    return {
        "kind": kind,
        "src": src_path,
        "src_size": src_size,
        "cropped_size": cropped_size,
        "out": out_path,
        "out_size": (spec["width"], spec["height"]),
        "out_bytes": os.path.getsize(out_path),
        "quality": spec["quality"],
        "upscaled": cropped_size[0] < spec["width"] or cropped_size[1] < spec["height"],
    }


def self_test():
    """Generate a 1600x900 source, run both kinds, assert exact output."""
    import tempfile
    from PIL import Image

    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, "src-16x9.png")
        # Gradient so crop/resize/compress all have real work to do.
        img = Image.new("RGB", (1600, 900))
        px = img.load()
        for y in range(900):
            for x in range(0, 1600, 8):
                c = (x * 255 // 1600, y * 255 // 900, 128)
                for dx in range(8):
                    px[x + dx, y] = c
        img.save(src)
        for kind in ("avatar", "cover"):
            out = os.path.join(td, f"out-{kind}.webp")
            info = process(kind, src, out)
            with Image.open(out) as check:
                assert check.format == "WEBP", check.format
                assert check.size == (SPECS[kind]["width"], SPECS[kind]["height"]), check.size
            print(f"self-test {kind}: {info['src_size']} -> crop {info['cropped_size']}"
                  f" -> {info['out_size']} webp q{info['quality']}, {info['out_bytes']} bytes OK")
    print("self-test passed")


def main():
    parser = argparse.ArgumentParser(description="成员头像/资料卡背景自动裁切、缩放、WebP 压缩")
    parser.add_argument("kind", nargs="?", choices=["avatar", "cover"],
                        help="avatar=头像(160x160) cover=资料卡背景(1024x416)")
    parser.add_argument("image", nargs="?", help="源图片路径（任意尺寸/比例）")
    parser.add_argument("--out", help="输出路径（默认：源图旁 <名>.<kind>.webp）")
    parser.add_argument("--member-id", type=int,
                        help="目标成员 id；给了就打印可直接照抄的入库动作参数")
    parser.add_argument("--focus-x", type=float, help="裁切焦点 x（0..1）")
    parser.add_argument("--focus-y", type=float, help="裁切焦点 y（0..1）")
    parser.add_argument("--self-test", action="store_true", help="自测后退出")
    args = parser.parse_args()

    if args.self_test:
        self_test()
        return
    if not args.kind or not args.image:
        parser.error("需要 kind（avatar|cover）和源图片路径，或用 --self-test")
    if not os.path.isfile(args.image):
        sys.exit(f"源图片不存在：{args.image}")

    out = args.out
    if not out:
        stem = os.path.splitext(os.path.abspath(args.image))[0]
        out = f"{stem}.{args.kind}.webp"

    info = process(args.kind, args.image, out, args.focus_x, args.focus_y)
    print(f"{info['kind']}: {info['src']} {info['src_size'][0]}x{info['src_size'][1]}"
          f" -> 裁切 {info['cropped_size'][0]}x{info['cropped_size'][1]}"
          f" -> {info['out_size'][0]}x{info['out_size'][1]} WebP q{info['quality']}"
          f"（{info['out_bytes']} 字节）")
    print(f"产物：{info['out']}")
    if info["upscaled"]:
        print("注意：源图裁切后小于目标尺寸，已放大到规格尺寸，可能偏糊，建议换更大原图")
    member = args.member_id if args.member_id is not None else "<成员id>"
    print("入库关联角色（artifact 动作 setMemberImage）："
          f'{{"memberId": {member}, "kind": "{args.kind}", '
          f'"file": {{"$file": "{info["out"]}"}}}}')


if __name__ == "__main__":
    main()
