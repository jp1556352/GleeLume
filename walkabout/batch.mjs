import * as T from './vendor/three.mjs';

// Combine fixed architecture in neighbourhoods. Keep live objects, alpha,
// custom shaders, skinning and instanced vegetation in their original form.
export function batch(group) {
  const batches=new Map();
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.78});
  function include(o) {
    if(o.userData.live || o.isInstancedMesh) return;
    if(o.isMesh && !Array.isArray(o.material) && o.material.isMeshStandardMaterial &&
      !o.material.transparent && o.geometry.attributes.normal && o.geometry.attributes.uv &&
      !o.geometry.attributes.color && !o.children.length) {
      const mat=o.material.userData.flatPaint?paint:o.material;
      const p=new T.Vector3().setFromMatrixPosition(o.matrixWorld);
      const key=[mat.id,Math.round(p.x/32),Math.round(p.z/32),o.castShadow].join('/');
      if(!batches.has(key)) batches.set(key,{mat,items:[]});
      batches.get(key).items.push(o);
    } else o.children.forEach(include);
  }
  group.updateMatrixWorld(true);
  include(group);
  const inverse=group.matrixWorld.clone().invert();
  for(const {mat,items} of batches.values()) {
    if(items.length<2) continue;
    let size=0,count=0;
    for(const {geometry:g} of items) {
      size+=g.attributes.position.count;
      count+=g.index?.count??g.attributes.position.count;
    }
    const vertices=new Float32Array(size*3),normals=new Float32Array(size*3);
    const colors=mat===paint?new Float32Array(size*3):null,uvs=new Float32Array(size*2);
    const indices=size>65535?new Uint32Array(count):new Uint16Array(count);
    const matrix=new T.Matrix4(),normalMatrix=new T.Matrix3(),v=new T.Vector3();
    let base=0,cursor=0;
    for(const o of items) {
      const g=o.geometry,{position,normal,uv}=g.attributes;
      matrix.multiplyMatrices(inverse,o.matrixWorld);
      normalMatrix.getNormalMatrix(matrix);
      for(let i=0;i<position.count;i++) {
        const offset=base+i;
        v.fromBufferAttribute(position,i).applyMatrix4(matrix).toArray(vertices,3*offset);
        v.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix).toArray(normals,3*offset);
        if(colors) o.material.color.toArray(colors,3*offset);
        uvs[offset*2]=uv.getX(i); uvs[offset*2+1]=uv.getY(i);
      }
      const n=g.index?.count??position.count;
      for(let i=0;i<n;i++) indices[cursor++]=base+(g.index?g.index.getX(i):i);
      base+=position.count;
      o.removeFromParent();
    }
    const merged=new T.BufferGeometry();
    merged.setIndex(new T.BufferAttribute(indices,1));
    for(const [key,array,components] of [['position',vertices,3],['normal',normals,3],['color',colors,3],['uv',uvs,2]])
      if(array) merged.setAttribute(key,new T.BufferAttribute(array,components));
    const mesh=new T.Mesh(merged,mat);
    mesh.receiveShadow=true;
    mesh.castShadow=items[0].castShadow;
    group.add(mesh);
  }
}
