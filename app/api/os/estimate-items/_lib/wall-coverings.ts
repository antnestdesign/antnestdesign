import { finite, freezeDefinition, object } from './model.js';
import { WALL_COVERING_UNSELECTED, wallCoveringArea } from '../../../../../public/os-app/src/wall-covering-inputs.js';

// Zinus 2026-11-20, page 5. Use the printed box price even if the square-meter
// price would imply a different rounded amount. These are material costs only.
const products = [
  [1, '구정 오브월', '1194×2440×9', 5.83, 145750],
  [2, '구정 오브월', '590×2440×9', 2.88, null],
  [3, '구정 빅슬랩', '1212×2440×8', 2.96, 171680],
  [4, '구정 리모델링월', '900×2400×9.5', 2.16, null],
  [5, '구정 리모델링월', '900×2700×9.5', 2.43, null],
  [6, '한솔 커버베이직', '1200×2400×6', 2.88, 69120],
  [7, '한솔 스토리월', '390×790×9', 1.54, 30800],
  [8, '한솔 스토리월', '590×1200×9', 2.832, 70800],
  [9, '한솔 스토리월', '800×2420×9', 3.872, 108400],
  [10, '한솔 콜렉트월 WHOLE 일반', '1200×2400×8', 2.88, 86400],
  [11, '한솔 콜렉트월 WHOLE 블랙', '1200×2400×8', 2.88, 95000],
  [12, '한솔 콜렉트월 HALF 일반', '590×2400×8', 2.83, 99000],
  [13, '한솔 콜렉트월 HALF 블랙', '590×2400×8', 2.83, 107540],
  [14, '한솔 콜렉트월 HALF 로이실버', '590×2400×8', 2.83, 127350],
  [15, '동화 디자인월', '325×790×9', 1.54, 30800],
  [16, '동화 디자인월', '590×1200×9', 2.83, 70750],
  [17, '동화 시그니월', '1010×2460×9', 4.97, 149100],
] as const;

const versionId = (product: number, version: number) =>
  `42cd9c58-5929-5b54-9646-${product.toString(16).padStart(8,'0')}${version.toString(16).padStart(4,'0')}`;

// Keep published version IDs and their prices immutable. Estimates also pin
// the full definition so reopening a quote never fetches the latest price.
export const wallCoveringVersions = products.map(([number, product, dimensions, pack, cost]) => ({
  id: versionId(number, 1),
  template_id: versionId(number, 0),
  version: 1,
  catalog_group: 'wallCovering',
  frozen: freezeDefinition({
    schema: 1, trade: 'carpentry', name: `${product} · ${dimensions}mm (자재)`,
    spec: `${pack}㎡/박스 · 자재만`, unit: '박스', recipe: {kind:'pack',step:pack,waste:0},
    components: [], pricing: {kind:'direct',costUnit:cost},
  }, []),
}));

export const wallCoveringVersion = (id: string) => wallCoveringVersions.find(row => row.id === id.toLowerCase());

export function wallCoveringMeasurements(raw: unknown) {
  const values=object(raw,['quantity','length','height']);
  const length=finite(values.length??0);
  const height=finite(values.height??0);
  // Earlier saved quotes carry a manually entered area. New zones and edited
  // dimensions omit it, so the server calculates area from the dimensions.
  const area=Object.hasOwn(values,'quantity')?finite(values.quantity):wallCoveringArea(length,height);
  return {area,length,height,complete:area>0&&length>0};
}

export function wallCoveringWork(selections: unknown) {
  let length=0, incomplete=false, missingProduct=false;
  if(Array.isArray(selections))for(const selection of selections){
    if(selection?.versionId===WALL_COVERING_UNSELECTED){missingProduct=true;continue;}
    if(typeof selection?.versionId!=='string'||wallCoveringVersion(selection.versionId)?.frozen.costUnit==null)continue;
    const scope=wallCoveringMeasurements(selection.inputs);
    if(scope.complete)length+=scope.length;
    else incomplete=true;
  }
  return {length,incomplete,missingProduct};
}

export const wallCoveringMeasurementsMissing='벽장재 구역별 가로길이와 세로높이를 입력해 주세요.';
export const wallCoveringProductMissing='벽장재 구역별 자재를 선택해 주세요.';
