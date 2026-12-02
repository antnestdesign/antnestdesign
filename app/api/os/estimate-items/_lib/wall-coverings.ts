import { finite, freezeDefinition, object } from './model.js';
import { WALL_COVERING_UNSELECTED, wallCoveringArea } from '../../../../../public/os-app/src/wall-covering-inputs.js';
import { managedPrice, wallCoveringPriceKey, WALL_COVERING_PRODUCTS } from '../../_lib/calculation/managed-trade-prices.js';

const versionId = (product: number, version: number) =>
  `42cd9c58-5929-5b54-9646-${product.toString(16).padStart(8,'0')}${version.toString(16).padStart(4,'0')}`;

const policyPrefix = '42cd9c58-5929-5b54-9647-';
export function wallCoveringPolicyVersion(id: string) {
  const key = id.toLowerCase();
  if (!key.startsWith(policyPrefix)) return null;
  const tail = key.slice(policyPrefix.length);
  if (!/^[0-9a-f]{12}$/.test(tail)) return null;
  const product = parseInt(tail.slice(0,4),16), version = parseInt(tail.slice(4),16);
  return version > 0 && version <= 2147483647 && WALL_COVERING_PRODUCTS.some(row=>row[0]===product) ? version : null;
}

// Older selections continue to resolve to their original ID and price.
export function wallCoveringVersionsForPolicy(policy?: {version:number;config?:{prices:Record<string,number|null>}}) {
  return WALL_COVERING_PRODUCTS.map(([number, product, dimensions, pack, originalCost]) => {
    const productNo = Number(number);
    const cost = managedPrice(policy?.config,wallCoveringPriceKey(productNo));
    const version = policy?.version && cost !== originalCost ? policy.version : 0;
    const id = version ? `${policyPrefix}${productNo.toString(16).padStart(4,'0')}${version.toString(16).padStart(8,'0')}` : versionId(productNo,1);
    return {
      id,template_id:versionId(productNo,0),version:version+1,catalog_group:'wallCovering',
      frozen:freezeDefinition({
        schema:1,trade:'carpentry',name:`${product} · ${dimensions}mm (자재)`,
        spec:`${pack}㎡/박스 · 자재만`,unit:'박스',recipe:{kind:'pack',step:pack,waste:0},
        components:[],pricing:{kind:'direct',costUnit:cost},
      },[]),
    };
  });
}

export const wallCoveringVersions = wallCoveringVersionsForPolicy();
export const wallCoveringVersion = (id: string) => wallCoveringVersions.find(row => row.id === id.toLowerCase());
export const isWallCoveringVersion = (id: string) => Boolean(wallCoveringVersion(id) || wallCoveringPolicyVersion(id));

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
    if(typeof selection?.versionId!=='string'||!(wallCoveringVersion(selection.versionId)?.frozen.costUnit!=null||wallCoveringPolicyVersion(selection.versionId)))continue;
    const scope=wallCoveringMeasurements(selection.inputs);
    if(scope.complete)length+=scope.length;
    else incomplete=true;
  }
  return {length,incomplete,missingProduct};
}

export const wallCoveringMeasurementsMissing='벽장재 구역별 가로길이와 세로높이를 입력해 주세요.';
export const wallCoveringProductMissing='벽장재 구역별 자재를 선택해 주세요.';
