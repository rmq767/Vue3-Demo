<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 2：底图与瓦片服务（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 地图上的底图不是一整张图片，而是被切成无数张小方片（瓦片），
 * 按缩放级别 z 组成「金字塔」：缩放越大，瓦片越多、越清晰。
 *
 * 本页是底图服务的技术实验台：
 *   - 输入经纬度与缩放级别，算出它落在哪张瓦片、这张瓦片覆盖多大范围；
 *   - 在画布上把当前瓦片和周围 3×3 邻居画出来，直观看懂瓦片金字塔；
 *   - 按 XYZ / WMTS / WMS 三种协议拼出真实的请求 URL；
 *   - 模拟主备源故障，验证降级链：都挂了就自动无底图，不阻塞数据层。
 *
 * ============ 已给出（不用改） ============
 *   - 页面布局与样式、TileGridView.vue（已经写好网格绘制）
 *   - shared/tiles.ts 里的常量、clampMercatorLat、mercatorX / mercatorY、withToken
 *
 * ============ 你要补（4 个核心函数，都在 shared/tiles.ts） ============
 *   核心 2-1：lngLatToTile     经纬度 → 瓦片行列号
 *   核心 2-2：tileBounds       瓦片行列号 → 经纬度包围盒
 *   核心 2-3：buildTileRequest 拼 XYZ / WMTS / WMS 请求 URL
 *   核心 2-4：pickTileSource   可用底图源选择（降级链）
 *
 * ============ 验收 ============
 *   实现后把 shared/tiles.test.ts 的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/tiles.test.ts
 *   页面验收：
 *   1. 默认 103.93, 31.045, z=12 时显示 x=3230、y=1676；
 *   2. 网格画布出现 3×3 瓦片与行列号；
 *   3. 切换 XYZ / WMTS / WMS 能看到不同格式的请求 URL；
 *   4. 把全部候选源设为离线，页面提示「自动降级为无底图」。
 */
<template>
  <div class="cs-page c02">
    <header class="cs-topbar">
      <a class="cs-brand" href="#/GisCapstone" @click.prevent="go('/GisCapstone')">
        <i />
        GisCapstone
      </a>
      <div class="cs-crumb">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <span>/</span>
        <span>阶段 2 · 底图与瓦片服务</span>
      </div>
      <nav class="cs-nav">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <button type="button" @click="go('/GisCapstone/C01')">阶段 1 · 数据接入</button>
        <button type="button" class="is-active">阶段 2 · 瓦片服务</button>
      </nav>
    </header>

    <main class="c02-main">
      <section class="c02-head">
        <div>
          <span class="c02-kicker">STAGE 02 · 模板</span>
          <h1>底图与瓦片服务</h1>
          <p>
            把底图服务的三个技术点拆开做：Web Mercator 瓦片数学、XYZ / WMTS / WMS 请求协议、
            以及主备源失败时的降级策略。全部逻辑都在 shared/tiles.ts，页面展示已由我给出。
          </p>
        </div>
        <div class="c02-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag">Web Mercator</span>
          <span class="cs-tag">XYZ / WMTS / WMS</span>
          <span class="cs-tag">降级链</span>
        </div>
      </section>

      <div class="c02-grid">
        <!-- 左列：瓦片计算器 + 网格 -->
        <div class="c02-col">
          <section class="cs-card c02-card">
            <div class="cs-section-head">
              <div>
                <h2>瓦片计算器</h2>
                <p>输入一个经纬度与缩放级别，观察它落在哪张瓦片、这张瓦片覆盖的范围。</p>
              </div>
              <em>核心 2-1 / 2-2</em>
            </div>

            <div class="c02-form-row">
              <label>
                经度 lon
                <input v-model.number="lon" type="number" step="0.001" />
              </label>
              <label>
                纬度 lat
                <input v-model.number="lat" type="number" step="0.001" />
              </label>
              <label class="c02-zoom">
                缩放级别 z = {{ zoom }}
                <input v-model.number="zoom" type="range" min="0" max="18" />
              </label>
            </div>

            <div class="c02-result-grid">
              <div>
                <span>瓦片列 x</span>
                <strong>{{ tile.x }}</strong>
              </div>
              <div>
                <span>瓦片行 y</span>
                <strong>{{ tile.y }}</strong>
              </div>
              <div>
                <span>所在瓦片</span>
                <strong class="is-code">{{ tile.z }}/{{ tile.x }}/{{ tile.y }}</strong>
              </div>
            </div>

            <div v-if="boundsReady" class="c02-bounds">
              <div>
                <span>west</span>
                <strong>{{ bounds.west.toFixed(5) }}°</strong>
              </div>
              <div>
                <span>south</span>
                <strong>{{ bounds.south.toFixed(5) }}°</strong>
              </div>
              <div>
                <span>east</span>
                <strong>{{ bounds.east.toFixed(5) }}°</strong>
              </div>
              <div>
                <span>north</span>
                <strong>{{ bounds.north.toFixed(5) }}°</strong>
              </div>
            </div>
            <p v-else class="c02-hint">
              实现 <code>tileBounds()</code> 后，这里会显示瓦片覆盖的经纬度范围。
            </p>

            <TileGridView :x="tile.x" :y="tile.y" :z="tile.z" />
          </section>

          <section class="cs-card c02-card">
            <div class="cs-section-head">
              <div>
                <h2>技术要点</h2>
                <p>这几个坑在接入真实底图服务时几乎必踩。</p>
              </div>
            </div>
            <ul class="c02-notes">
              <li>
                <strong>Web Mercator（EPSG:3857）</strong>
                <span>经纬度先投影成平面米，再切瓦片；纬度超过 ±85.05112878° 会被拉到无穷大，必须先夹紧。</span>
              </li>
              <li>
                <strong>瓦片 y 轴朝南</strong>
                <span>左上角是 (0,0)，往下 y 增大；概念上「北在上」，所以画网格时要把 y 翻转一次。</span>
              </li>
              <li>
                <strong>WMTS 行列别写反</strong>
                <span>KVP 参数里 <code>TILEROW=y</code>、<code>TILECOL=x</code>，写反会整张图错位。</span>
              </li>
              <li>
                <strong>WMS 不是瓦片金字塔</strong>
                <span>它是按 BBOX 实时出图；接入 Cesium 对应 <code>WebMapServiceImageryProvider</code>，XYZ 对应 <code>UrlTemplateImageryProvider</code>。</span>
              </li>
              <li>
                <strong>降级优先于报错</strong>
                <span>所有底图源都失败时返回 null，页面切无底图；矢量的数据图层照常渲染。</span>
              </li>
            </ul>
          </section>
        </div>

        <!-- 右列：请求拼装 + 降级链 + 核心函数 -->
        <div class="c02-col">
          <section class="cs-card c02-card">
            <div class="cs-section-head">
              <div>
                <h2>请求 URL 拼装</h2>
                <p>切换服务协议，观察同一个瓦片在不同标准下的请求长什么样。</p>
              </div>
              <em>核心 2-3</em>
            </div>

            <div class="c02-type-tabs">
              <button
                v-for="item in SERVICE_TYPES"
                :key="item.value"
                type="button"
                :class="{ 'is-active': service.type === item.value }"
                @click="changeServiceType(item.value)"
              >
                {{ item.label }}
              </button>
            </div>

            <div class="c02-form-col">
              <label>
                服务地址
                <input v-model.trim="service.url" type="text" spellcheck="false" />
              </label>
              <div v-if="service.type !== 'xyz'" class="c02-form-row">
                <label>
                  layer
                  <input v-model.trim="service.layer" type="text" spellcheck="false" />
                </label>
                <label v-if="service.type === 'wmts'">
                  style
                  <input v-model.trim="service.style" type="text" spellcheck="false" />
                </label>
              </div>
              <label>
                token（可选）
                <input v-model.trim="service.token" type="text" placeholder="鉴权 key" spellcheck="false" />
              </label>
            </div>

            <div class="c02-url-box">
              <span>当前瓦片请求 URL</span>
              <code>{{ requestUrl }}</code>
            </div>
          </section>

          <section class="cs-card c02-card">
            <div class="cs-section-head">
              <div>
                <h2>底图源降级链</h2>
                <p>勾掉在线开关或调高延迟，观察主备源如何切换；全部不可用就降级为无底图。</p>
              </div>
              <em>核心 2-4</em>
            </div>

            <ul class="c02-sources">
              <li
                v-for="source in candidates"
                :key="source.id"
                :class="{ 'is-picked': picked?.id === source.id }"
              >
                <div class="c02-source-name">
                  <strong>{{ source.name }}</strong>
                  <small>priority {{ source.priority }}</small>
                </div>
                <label class="c02-source-online">
                  <input v-model="source.online" type="checkbox" />
                  在线
                </label>
                <label class="c02-source-latency">
                  延迟
                  <input v-model.number="source.latencyMs" type="number" min="0" step="10" />
                  ms
                </label>
                <span v-if="picked?.id === source.id" class="cs-tag is-success">当前选中</span>
              </li>
            </ul>

            <div v-if="picked" class="c02-picked">
              当前底图源：<strong>{{ picked.name }}</strong>（延迟 {{ picked.latencyMs }} ms）
            </div>
            <div v-else class="c02-picked is-fallback">
              无可用底图源 → 自动降级为无底图模式，数据图层仍可读。
            </div>
          </section>

          <section class="cs-card c02-card">
            <div class="cs-section-head">
              <div>
                <h2>你要补的核心函数</h2>
                <p>全部在 shared/tiles.ts，每个 TODO 上方都有步骤、常见坑和验收。</p>
              </div>
              <em>4 个</em>
            </div>
            <ul class="c02-todos">
              <li><code>lngLatToTile(lon, lat, z)</code><span>经纬度 → 瓦片行列号</span></li>
              <li><code>tileBounds(x, y, z)</code><span>瓦片 → 经纬度包围盒</span></li>
              <li><code>buildTileRequest(config)</code><span>拼 XYZ / WMTS / WMS URL</span></li>
              <li><code>pickTileSource(candidates)</code><span>降级链选源</span></li>
            </ul>
            <p class="c02-test-cmd">
              验收：<code>npx vitest run src/views/GisCapstone/shared/tiles.test.ts</code>
            </p>
          </section>
        </div>
      </div>
    </main>

    <footer class="c02-footer">
      <span>GisCapstone · 阶段 2 / 7</span>
      <span>示例数据仅用于验证技术链路</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import TileGridView from "@/components/GisCapstone/TileGridView.vue";
import {
  buildTileRequest,
  lngLatToTile,
  pickTileSource,
  tileBounds,
  type TileServiceType,
  type TileSourceCandidate,
} from "./shared/tiles";

const router = useRouter();

const SERVICE_TYPES: { value: TileServiceType; label: string }[] = [
  { value: "xyz", label: "XYZ 模板" },
  { value: "wmts", label: "WMTS（KVP）" },
  { value: "wms", label: "WMS（GetMap）" },
];

const DEFAULT_URLS: Record<TileServiceType, string> = {
  xyz: "https://tile.example.com/{z}/{x}/{y}.png",
  wmts: "https://gis.example.com/wmts",
  wms: "https://gis.example.com/wms",
};

/* —— 瓦片计算器状态（示例坐标：成都附近，z=12） —— */
const lon = ref(103.93);
const lat = ref(31.045);
const zoom = ref(12);

/** 调用你实现的 lngLatToTile；未实现时返回 0,0 占位 */
const tile = computed(() => lngLatToTile(lon.value, lat.value, zoom.value));

/** 调用你实现的 tileBounds；未实现时返回全 0，用 east > west 判断是否可用 */
const bounds = computed(() => tileBounds(tile.value.x, tile.value.y, tile.value.z));
const boundsReady = computed(
  () => bounds.value.east > bounds.value.west && bounds.value.north > bounds.value.south,
);

/* —— 请求拼装状态 —— */
const service = reactive({
  type: "xyz" as TileServiceType,
  url: DEFAULT_URLS.xyz,
  layer: "base-map",
  style: "default",
  tileMatrixSet: "WebMercatorQuad",
  token: "",
});

/** 切换协议时顺便把地址换成该协议对应的示例地址，减少手输成本 */
function changeServiceType(type: TileServiceType): void {
  service.type = type;
  service.url = DEFAULT_URLS[type];
}

/** 调用你实现的 buildTileRequest；未实现时返回占位提示文字 */
const requestUrl = computed(() =>
  buildTileRequest({
    type: service.type,
    url: service.url,
    x: tile.value.x,
    y: tile.value.y,
    z: tile.value.z,
    layer: service.layer,
    style: service.style,
    tileMatrixSet: service.tileMatrixSet,
    token: service.token,
  }),
);

/* —— 降级链演示数据 —— */
const candidates = reactive<TileSourceCandidate[]>([
  { id: "local", name: "本地离线瓦片包", priority: 1, online: true, latencyMs: 8 },
  { id: "main", name: "主瓦片服务", priority: 2, online: true, latencyMs: 120 },
  { id: "backup", name: "备用瓦片服务", priority: 3, online: true, latencyMs: 320 },
]);

/** 调用你实现的 pickTileSource；没有可用源时返回 null */
const picked = computed(() => pickTileSource(candidates));

function go(path: string): void {
  router.push(path);
}
</script>

<style lang="scss" src="./shared/capstone.scss"></style>

<style scoped lang="scss">
.c02-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 26px 28px 40px;
}

.c02-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 22px;

  h1 {
    margin: 6px 0 0;
    font-size: 28px;
    font-weight: 600;
  }

  p {
    max-width: 760px;
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 1.8;
    color: var(--text-2);
  }
}

.c02-kicker {
  display: inline-block;
  padding: 4px 9px;
  border-radius: 4px;
  background: rgba(11, 110, 153, 0.1);
  border: 1px solid rgba(11, 110, 153, 0.24);
  color: var(--primary);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.c02-head-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.c02-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 16px;
  align-items: start;
}

.c02-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.c02-card {
  padding: 20px;

  .cs-section-head {
    margin-bottom: 14px;

    h2 {
      font-size: 15px;
    }

    p {
      font-size: 11px;
    }
  }
}

.c02-form-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 10px;
    color: var(--muted);
  }

  input[type="number"],
  input[type="text"] {
    height: 32px;
    padding: 0 9px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: 12px;
    outline: none;
    font-variant-numeric: tabular-nums;

    &:focus {
      border-color: var(--primary);
    }
  }

  .c02-zoom {
    grid-column: 1 / -1;

    input[type="range"] {
      width: 100%;
      accent-color: var(--primary);
    }
  }
}

.c02-form-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 12px;

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 10px;
    color: var(--muted);
  }

  input {
    height: 32px;
    padding: 0 9px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    outline: none;

    &:focus {
      border-color: var(--primary);
    }
  }
}

.c02-result-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 10px;

  div {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 9px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface-alt);
  }

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 18px;
    font-weight: 600;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;

    &.is-code {
      font-size: 13px;
      padding-top: 3px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
  }
}

.c02-bounds {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 12px;

  div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 7px 8px;
    border-radius: 5px;
    border: 1px dashed var(--border);
  }

  span {
    font-size: 9px;
    color: var(--muted);
  }

  strong {
    font-size: 11px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
}

.c02-hint {
  margin: 0 0 12px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px dashed var(--border-strong);
  background: var(--surface-alt);
  font-size: 11px;
  color: var(--text-2);

  code {
    font-size: 10px;
    color: var(--primary);
  }
}

.c02-notes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 9px 11px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  strong {
    font-size: 11px;
    font-weight: 600;
  }

  span {
    font-size: 10px;
    line-height: 1.7;
    color: var(--text-2);
  }

  code {
    font-size: 10px;
    color: var(--primary);
  }
}

.c02-type-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 12px;

  button {
    flex: 1;
    height: 32px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text-2);
    font-size: 11px;
    cursor: pointer;
    transition: all 0.16s ease;

    &:hover {
      border-color: var(--primary);
      color: var(--primary);
    }

    &.is-active {
      border-color: var(--primary);
      background: rgba(11, 110, 153, 0.1);
      color: var(--primary);
      font-weight: 600;
    }
  }
}

.c02-url-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px dashed rgba(11, 110, 153, 0.4);
  background: #f4fafc;

  span {
    font-size: 10px;
    color: var(--muted);
  }

  code {
    font-size: 11px;
    line-height: 1.7;
    color: var(--text);
    word-break: break-all;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c02-sources {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    font-size: 10px;
    color: var(--text-2);
    flex-wrap: wrap;

    &.is-picked {
      border-color: rgba(46, 125, 50, 0.45);
      background: rgba(46, 125, 50, 0.04);
    }
  }
}

.c02-source-name {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 120px;

  strong {
    font-size: 11px;
    font-weight: 600;
    color: var(--text);
  }

  small {
    font-size: 9px;
    color: var(--muted);
  }
}

.c02-source-online {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  cursor: pointer;
}

.c02-source-latency {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;

  input {
    width: 64px;
    height: 26px;
    padding: 0 6px;
    border-radius: 5px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
  }
}

.c02-picked {
  padding: 9px 11px;
  border-radius: 6px;
  border: 1px solid rgba(46, 125, 50, 0.3);
  background: rgba(46, 125, 50, 0.06);
  font-size: 11px;
  color: var(--success);

  &.is-fallback {
    border-color: rgba(169, 101, 0, 0.35);
    background: rgba(169, 101, 0, 0.06);
    color: var(--warning);
  }
}

.c02-todos {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  code {
    font-size: 10px;
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  span {
    font-size: 10px;
    color: var(--text-2);
    white-space: nowrap;
  }
}

.c02-test-cmd {
  margin: 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--muted);

  code {
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c02-footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  max-width: 1240px;
  margin: 0 auto;
  padding: 16px 28px 26px;
  border-top: 1px solid var(--border);
  font-size: 10px;
  color: var(--muted);
}

@media (max-width: 1080px) {
  .c02-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .c02-head-tags {
    justify-content: flex-start;
  }

  .c02-grid {
    grid-template-columns: 1fr;
  }
}
</style>
