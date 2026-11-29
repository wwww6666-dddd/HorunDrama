# FFmpeg 源码与构建信息

本仓库分发的 `apps/desktop/resources/ffmpeg/ffmpeg.exe` 是 **GPL-3.0** 构建（构建参数含
`--enable-gpl --enable-version3`）。为满足 GPL 的对应源码要求，随发布提供以下信息：

## 二进制对应的源码

- 上游项目：FFmpeg
- 版本：`N-92722-gf22fcd4483`
- 提交：`f22fcd4483`
- 源码归档：<https://github.com/FFmpeg/FFmpeg/archive/f22fcd4483.tar.gz>
- 本地归档：`release/third_party/ffmpeg/ffmpeg-N-92722-gf22fcd4483-source.tar.gz`
- 归档 SHA-256：`4F8E7A78028CCFB7E5F4DBB7A9C9DCA34B560985B52117E8A4A0AE400977CDE5`

## 构建参数（`ffmpeg -version` 原样摘录）

```text
--enable-gpl --enable-version3 --enable-sdl2 --enable-fontconfig --enable-gnutls
--enable-iconv --enable-libass --enable-libbluray --enable-libfreetype
--enable-libmp3lame --enable-libopencore-amrnb --enable-libopencore-amrwb
--enable-libopenjpeg --enable-libopus --enable-libshine --enable-libsnappy
--enable-libsoxr --enable-libtheora --enable-libtwolame --enable-libvpx
--enable-libwavpack --enable-libwebp --enable-libx264 --enable-libx265
--enable-libxml2 --enable-libzimg --enable-lzma --enable-zlib --enable-gmp
--enable-libvidstab --enable-libvorbis --enable-libvo-amrwbenc
--enable-libmysofa --enable-libspeex --enable-libxvid --enable-libaom
--enable-libmfx --enable-amf --enable-ffnvcodec --enable-cuvid
--enable-d3d11va --enable-nvenc --enable-nvdec --enable-dxva2 --enable-avisynth
--enable-libopenmpt
```

完整输出：`ffmpeg version N-92722-gf22fcd4483`，`built with gcc 8.2.1 (GCC) 20181201`。

## 第三方库

该构建同时链接了 `libx264`、`libx265`、`libvpx`、`libaom`、`libass`、`libfreetype`、
`libmp3lame`、`libopus`、`libvorbis`、`libtheora`、`libwebp`、`libopenjpeg` 等库。
这些库的许可证与源码由各自上游项目提供；FFmpeg 源码归档保留了构建系统与版本配置，
用于定位对应版本。发布说明中同时给出本归档，作为与二进制对应的源码集合。

## 书面 offer

自本版本发布之日起 3 年内，如上述 GitHub 归档不可访问，可通过项目仓库
<https://github.com/wwww6666-dddd/HorunDrama/issues> 或 `hoppetthappy@gmail.com`
联系分发者，获取与本二进制对应的 FFmpeg 及构建参数所链接库的完整源码副本。
