import * as T from 'three';
import { LAKES } from '../../../../packages/shared/src/survival.ts';
import { ISLAND, WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import { clamp, obstacles, randomFrom, terrainHeight, terrainSlope, waterLevel } from '../../../../packages/shared/src/world.ts';

const sunlight = new T.Vector3(-0.58, 0.43, 0.68).normalize();

function atmosphere(scene: T.Scene) {
  scene.fog = new T.FogExp2(0xb2c9c4, 0.00255);
  const sky = new T.Mesh(new T.SphereGeometry(890, 20, 12), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { sun: { value: sunlight } },
    vertexShader: `
      varying vec3 ray;
      void main(){ ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }
    `,
    fragmentShader: `
      uniform vec3 sun;
      varying vec3 ray;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(ray), sky=mix(vec3(.74,.82,.77),vec3(.15,.38,.47),pow(max(0.,d.y),.58));
        float s=max(0.,dot(d,sun));
        sky+=vec3(.38,.2,.08)*pow(s,10.);
        vec2 q=d.xz/(max(0.,d.y)+.21)*4.;
        float n=noise(q)*.64+noise(q*2.1)*.23+noise(q*6.7)*.13;
        float cloud=smoothstep(.54,.73,n)*smoothstep(.01,.27,d.y)*.76;
        sky=mix(sky,mix(vec3(.69,.74,.70),vec3(.97,.90,.74),pow(s,3.)),cloud);
        sky+=vec3(1.,.69,.29)*smoothstep(.9983,.9993,s);
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  sky.renderOrder = -5;
  scene.add(sky);
  return sky;
}

function makeLand(scene: T.Scene) {
  const grass = new T.Color('#64754a'), darkGrass = new T.Color('#344d3b');
  const rock = new T.Color('#797976'), sand = new T.Color('#c3af83'), snow = new T.Color('#cad2c9');
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.98 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 groundPos;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ngroundPos=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = 'varying vec3 groundPos;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      float grain=sin(groundPos.x*9.1+sin(groundPos.z*5.7))*cos(groundPos.z*11.2);
      float mottled=sin(groundPos.x*1.67+groundPos.z*.83)*cos(groundPos.x*.93-groundPos.z*1.31);
      float pixel=max(length(dFdx(groundPos.xz)),length(dFdy(groundPos.xz)));
      diffuseColor.rgb *= 1. + grain*.046*(1.-smoothstep(.17,.40,pixel)) + mottled*.08*(1.-smoothstep(.5,2.,pixel));`
    );
  };
  const chunk = 16;
  const count = ISLAND.extent * 2 / ISLAND.cell;
  const color = new T.Color(), normal = new T.Vector3();
  for (let iz = 0; iz < count; iz += chunk) {
    for (let ix = 0; ix < count; ix += chunk) {
      const w = Math.min(chunk, count - ix), d = Math.min(chunk, count - iz);
      const xyz: number[] = [], rgb: number[] = [], normals: number[] = [], indices: number[] = [];
      for (let row = 0; row <= d; row++) {
        for (let col = 0; col <= w; col++) {
          const x = (ix + col) * ISLAND.cell - ISLAND.extent, z = (iz + row) * ISLAND.cell - ISLAND.extent;
          const y = terrainHeight(x, z);
          xyz.push(x, y, z);
          normal.set(terrainHeight(x - 1, z) - terrainHeight(x + 1, z), 2,
            terrainHeight(x, z - 1) - terrainHeight(x, z + 1)).normalize();
          normals.push(normal.x, normal.y, normal.z);
          const vein = Math.sin(x * 0.07 + z * 0.03) * Math.cos(z * 0.09 - x * 0.02);
          const slope = 1 - normal.y;
          color.copy(grass).lerp(darkGrass, 0.27 + vein * 0.27)
            .lerp(sand, clamp((5 - y) / 5, 0, 1))
            .lerp(rock, clamp((slope - 0.092) * 3.2 + (y - 39) * 0.020, 0, 1))
            .lerp(snow, clamp((y - 74 + 9 * vein) * 0.048 - slope, 0, 1))
            .multiplyScalar(1 + 0.17 * vein + 0.06 * Math.sin(x * 0.49 + z * 0.68));
          rgb.push(color.r, color.g, color.b);
          if (row < d && col < w) {
            const a = row * (w + 1) + col, b = a + 1, c = a + w + 1;
            indices.push(a, c, b, b, c, c + 1);
          }
        }
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
      geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      const land = new T.Mesh(geometry, material);
      land.receiveShadow = true;
      scene.add(land);
    }
  }
}

function makeSea(scene: T.Scene) {
  const size = 256;
  const depth = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i / (size - 1) * 2 - 1) * ISLAND.extent;
      const z = (j / (size - 1) * 2 - 1) * ISLAND.extent;
      depth[j * size + i] = Math.round(clamp((terrainHeight(x, z) - waterLevel(x, z) + 18) / 22, 0, 1) * 255);
    }
  }
  const texture = new T.DataTexture(depth, size, size, T.RedFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  const uniforms = { time: { value: 0 }, depthMap: { value: texture },
    width: { value: ISLAND.extent * 2 }, sun: { value: sunlight } };
  const water = new T.Mesh(new T.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 world;
      void main(){ world=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(world,1.); }
    `,
    fragmentShader: `
      varying vec3 world;
      uniform float time, width;
      uniform sampler2D depthMap;
      uniform vec3 sun;
      void main() {
        vec2 p=world.xz, uv=p/width+.5;
        float mask=step(0.,uv.x)*step(0.,uv.y)*step(uv.x,1.)*step(uv.y,1.);
        float h=texture2D(depthMap,uv).r*22.-18.;
        h=mix(-18.,h,mask);
        float w1=p.x*.39+p.y*.21+time*1.6, w2=p.x*.14-p.y*.51-time*1.25;
        vec3 v=normalize(cameraPosition-world);
        vec3 n=normalize(vec3(sin(w1)*.085+sin(w2)*.037,1.,cos(w2)*.098+cos(w1)*.036));
        float shore=smoothstep(-11.,-.3,h);
        float fresnel=pow(1.-max(0.,dot(n,v)),4.);
        float sparkle=pow(max(0.,dot(reflect(-sun,n),v)),75.);
        vec3 water=mix(vec3(.035,.18,.24),vec3(.13,.42,.40),shore);
        water=mix(water,vec3(.44,.60,.59),fresnel*.76);
        float foam=smoothstep(.32,.97,sin(h*4.+time*1.6+sin(p.x*.34)*.7))
            *smoothstep(-3.,-.45,h)*(1.-smoothstep(-.35,.2,h));
        water=mix(water,vec3(.64,.77,.67),foam*.8)+sparkle*vec3(.8,.61,.31);
        float haze=1.-exp(-pow(distance(cameraPosition,world)*.00245,2.));
        water=mix(water,vec3(.54,.68,.65),haze);
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  water.position.y = ISLAND.sea;
  scene.add(water);
  for (const lake of LAKES) {
    const pool = new T.Mesh(new T.CircleGeometry(lake.radius, 40).rotateX(-Math.PI / 2), water.material);
    pool.position.set(lake.x, lake.level, lake.z);
    scene.add(pool);
  }
  return uniforms.time;
}

function vegetation(scene: T.Scene) {
  const pine = obstacles.filter(o => o.kind === 'pine');
  const rock = obstacles.filter(o => o.kind === 'rock');
  const trunkGeometry = new T.CylinderGeometry(0.08, 0.14, 1.7, 6).translate(0, 0.75, 0);
  const topGeometry = new T.BufferGeometry();
  const foliagePositions: number[] = [], foliageColors: number[] = [];
  const random = randomFrom(WORLD_SEED * 41);
  const tiers = [[0.56, 0.49, 1.22], [0.9, 0.42, 1.48], [1.18, 0.29, 1.72], [1.4, 0.19, 1.91]];
  for (const [base, radius, tip] of tiers) {
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI * 2 / 9, b = a + Math.PI * 2 / 9;
      const r = radius * (1 + 0.16 * Math.sin(i * 5 + base));
      foliagePositions.push(Math.cos(a) * r, base, Math.sin(a) * r, 0.07, tip, 0.04,
        Math.cos(b) * radius, base + 0.03, Math.sin(b) * radius);
      const shade = 0.75 + random() * 0.23;
      foliageColors.push(shade * .62, shade * .76, shade * .7, 1, 1, 0.94, shade, shade, shade * .9);
    }
  }
  topGeometry.setAttribute('position', new T.Float32BufferAttribute(foliagePositions, 3));
  topGeometry.setAttribute('color', new T.Float32BufferAttribute(foliageColors, 3));
  topGeometry.computeVertexNormals();
  const trunk = new T.InstancedMesh(trunkGeometry, new T.MeshStandardMaterial({ color: 0x493e30 }), pine.length);
  const top = new T.InstancedMesh(topGeometry, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }), pine.length);
  const stoneGeometry = new T.IcosahedronGeometry(0.86, 0).scale(1, 0.73, 0.87).translate(0, 0.29, 0);
  const boulders = new T.InstancedMesh(stoneGeometry, new T.MeshStandardMaterial({ roughness: .96, flatShading: true }), rock.length);
  const dummy = new T.Object3D(), col = new T.Color();
  for (const [objects, meshes] of [[pine, [trunk, top]], [rock, [boulders]]] as const) {
    objects.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.variant * Math.PI * 2, 0);
      dummy.scale.setScalar(p.size);
      dummy.updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(i, dummy.matrix);
      if (p.kind === 'pine') top.setColorAt(i, col.setHSL(.255 + p.variant * .14, .23 + p.variant * .21, .18 + p.variant * .14));
      else boulders.setColorAt(i, col.setHSL(.12 + p.variant * .38, .09, .26 + p.variant * .26));
    });
    for (const mesh of meshes) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  const blade = new T.BufferGeometry();
  blade.setAttribute('position', new T.Float32BufferAttribute([
    -.11, 0, 0, .08, 0, 0, -.18, .52, .12,
    -.05, 0, .05, .10, 0, .08, .25, .35, .14,
    -.05, 0, -.04, .09, 0, -.01, 0, .74, -.18
  ], 3));
  blade.computeVertexNormals();
  const grass = new T.InstancedMesh(blade, new T.MeshStandardMaterial({ side: T.DoubleSide }), 10500);
  let count = 0;
  for (let i = 0; i < 18200 && count < 10500; i++) {
    const near = i < 5600;
    const x = (random() - .5) * (near ? 125 : 520), z = (random() - .5) * (near ? 118 : 520) + (near ? 90 : 0);
    const y = terrainHeight(x, z);
    if (y < 2 || y > 52 || terrainSlope(x, z) > .62 || (Math.sin(x * .33) * Math.sin(z * .38) < -.32)) continue;
    dummy.position.set(x, y - .025, z);
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.scale.setScalar(.6 + random() * .89);
    dummy.updateMatrix();
    grass.setMatrixAt(count, dummy.matrix);
    grass.setColorAt(count++, col.setHSL(.15 + random() * .13, .21 + random() * .25, .24 + random() * .22));
  }
  grass.count = count;
  grass.receiveShadow = true;
  scene.add(grass);
}

export function island(scene: T.Scene) {
  const sky = atmosphere(scene);
  makeLand(scene);
  const waterTime = makeSea(scene);
  vegetation(scene);
  scene.add(new T.HemisphereLight(0xd7e8ed, 0x6b624c, 2.35));
  const sun = new T.DirectionalLight(0xffe1ad, 3.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 3, far: 165 });
  sun.shadow.normalBias = .16;
  sun.shadow.bias = -.00018;
  scene.add(sun, sun.target);
  return (time: number, focus: T.Vector3, camera: T.Camera) => {
    waterTime.value = time;
    sky.position.copy(camera.position);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(sunlight, 85);
  };
}

