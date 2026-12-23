# 听潮的声音

《潮汐之间》是一首为这段冲浪编写的 32 小节循环曲。每拍 0.96 秒，钢琴慢慢落下，尼龙弦吉他在句末接上旋律。穿过光圈时，五个音从左右两边依次展开。音乐跨过浪管和日夜转换，速度始终一致。

## 听感

默认音乐 55%，环境与动作 33%。进入浪管会收起海浪的高频，腾空时海声后退，落水声用平滑的起音包络混入。慢动作保持乐曲音高，海浪会再轻一点。按 M 可以静音，重新打开声音和调整音量时都有过渡。

拾取金羽时，吉他和钢琴快速上行三个音。出浪时用四个音回应。爬壁和俯冲采用两段经过低通处理的海浪，播放速度随时间平滑变化，声像随左右回旋方向移动。两段乐句受音乐音量控制，浪声受环境音量控制。

完美压浪时，金羽的轻响升高一个纯五度，落在下一道浪扑来前的空隙里。连浪只略微提高这一个音的音量。它跟随音乐滑杆，间隔小于 1.21 秒不会重复触发。

按默认音量导出 1.1 版操作片段，手动控浪、人物近景和四浪连滑的整体响度分别为 −24.5、−24.8、−24.3 LUFS，真峰值均未超过 −10 dBTP。

灵兽的呼声由缓慢下滑的基音、泛音和过滤后的浪声合成。上岸化雾时，尾音更短更轻。两次拾取分别用不同音区的尼龙弦和钢琴回应。月门打开后和声展开，被追上时以轻声的未解决音程收尾。脚步跟随跑动的步幅和着地时刻，停下时一同停下。呼声与脚步受环境音量控制，潮光和月门的音符受音乐音量控制。

| 文件 | 长度 | 用途 |
| --- | --- | --- |
| [dusk.mp3](../art/sound/dusk.mp3) | 122.88 秒 | 32 小节钢琴、吉他与铺底和声 |
| [break.mp3](../art/sound/break.mp3) | 46.08 秒 | 立体声海浪，两秒等功率交叉淡化，另取不同位置作为转向、起落和入管素材 |
| [halo.mp3](../art/sound/halo.mp3) | 8 秒 | 穿越光圈时出现一次的延音和弦 |
| [spirit.mp3](../art/sound/spirit.mp3) | 30 秒 | 灵兽出水、潮光、月门、化雾和追上时的六段声音 |
| [rush.mp3](../art/sound/rush.mp3) | 11 秒 | 金羽、爬壁、俯冲和出浪四段，分别从 0、3、5.5 和 7.5 秒处读取 |
| [steps.mp3](../art/sound/steps.mp3) | 3 秒 | 左右脚各三次沙地脚步，逐次选取并轻微调整音高 |

## 素材和重制

配器、旋律、和声、混响和混音保存在 [tools/score.mjs](../tools/score.mjs)。采样与海浪原始录音保存在 [studio/sound](../studio/sound)，只在重新生成音轨时需要。运行游戏仅加载成品音轨。

- 钢琴采用 [Meta Piano](https://github.com/facebookincubator/Meta-open-sound/tree/a35af6ccc89efbb119778d41d12db03ecafb3889/systems/instruments/meta-piano) 的 Vel01 单音。选择 MIDI 33 至 84，间隔三个半音，共 18 个音。源文件名形如 `INSPiano_Vel01_C4_01.ogg`。见[钢琴许可](../studio/sound/meta-piano.txt)。
- 吉他采用 [Meta Nylon Guitar](https://github.com/facebookincubator/Meta-open-sound/tree/a35af6ccc89efbb119778d41d12db03ecafb3889/systems/instruments/meta-nylon-guitar) 的 Vel01Finger 指弹。选择 MIDI 45 至 75，间隔三个半音，共 11 个音。见[吉他许可](../studio/sound/meta-nylon-guitar.txt)。
- 海浪来自 straget 的 [Big waves hit land.wav](https://freesound.org/people/straget/sounds/412308/)，保留了立体声 MP3 录音。截取起点 8.010 秒，先去除低频隆隆声，再收起刺耳的高频。
- 沙地脚步来自 Fantozzi 的 [Fantozzi’s Footsteps](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone)。取六段沙地接触音，去除低频震动并柔化高频。
- 以上录音与采样均使用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。署名随单文件游戏一并保留。

使用带 libmp3lame 的 FFmpeg 和 Node.js，在项目根目录执行 `pnpm score`，再用 `pnpm build` 更新离线游戏。可用 `FFMPEG` 指定程序路径、`SAMPLES` 指定输入目录、`MASTERS` 指定输出目录。中间 PCM 文件写入 `.qa/sound`。

游戏端 [TideMixer](../src/tide/music.ts) 使用 Web Audio 实时控制响度、声像和滤波器。预览沿用同一混音器，按动作发生的时间写入 48 kHz 双声道离线音轨，片尾单独淡出。
