// A landscaped, walk-through display of four miniature estate plots.
export function territories(b) {
  b.box(0,-.01,0,16,.05,16,'paving');
  for(const x of [-5,5]) for(const z of [-5,5]) {
    const colour=z>0?'#90b77e':'#c7a56a';
    b.box(x,.12,z,4.6,.24,4.6,'stone',true);
    b.box(x,.24,z,4.25,.12,4.25,colour);
    if(z>0) {
      for(const dx of [-1.2,1.2]) for(const dz of [-1.2,1.2]) {
        b.cylinder(x+dx,.69,z+dz,.10,.14,.82,'walnut');
        b.ball(x+dx,1.25,z+dz,.52,.66,.52,'#487849');
      }
    } else {
      b.box(x,.79,z,2.1,1.1,1.8,'brick');
      for(const side of [-1,1]) b.box(x+side*.56,1.51,z,1.35,.12,2.1,'slate').rotation.z=-side*.45;
      b.box(x,.74,z+.913,.49,.79,.04,'walnut');
      for(const dx of [-.65,.65]) b.box(x+dx,.95,z+.92,.32,.35,.04,'#b8dded');
    }
  }
  b.box(0,2.7,7.2,5.1,.56,.16,'#275e4e');
  b.label('Territory gardens',0,2.7,7.3,4.8,.48,'#275e4e','#fff7df');
  for(const x of [-2.45,2.45]) b.box(x,1.36,7.2,.15,2.72,.15,'walnut',true);
}
