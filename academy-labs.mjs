const exercises = {
  triggers: [
    ['Crear tarea ficticia', "return [{json:{title:'Entrega ficticia',due:'2027-01-15'}}];"],
    ['Construir aviso', "return $input.all().map(({json})=>({json:{...json,message:json.title+' vence el '+json.due}}));"],
  ],
  branches: [
    ['Preparar entradas', "return [{json:{title:'Con fecha',due:'2027-01-15'}},{json:{title:'Sin fecha'}}];"],
    ['Marcar salida de revisión', "return $input.all().map(({json})=>({json:{...json,route:json.due?'agenda':'revisión'}}));"],
  ],
  retries: [
    ['Simular dos entregas del evento', "return ['entrega-42','entrega-42','entrega-43'].map(id=>({json:{id}}));"],
    ['Conservar una vez cada identificador', "const events=new Map(); for(const item of $input.all()) if(!events.has(item.json.id)) events.set(item.json.id,item); return [...events.values()];"],
  ],
  optimization: [
    ['Simular diez registros', "return Array.from({length:10},(_,i)=>({json:{id:i,required:i<3}}));"],
    ['Reducir carga antes de consultar', "const items=$input.all();const selected=items.filter(item=>item.json.required);return [{json:{before:items.length,after:selected.length,selected:selected.map(item=>item.json.id)}}];"],
  ],
  cases: [
    ['Preparar un caso de seguimiento', "return [{json:{received:24,duplicates:4,failed:2}}];"],
    ['Elegir métricas verificables', "return $input.all().map(({json})=>({json:{...json,processed:json.received-json.duplicates-json.failed,tracked:['duplicados','fallos']}}));"],
  ],
};

export function academyLab(lesson) {
  const steps = exercises[lesson.id];
  if (!steps) return null;
  const nodes = [{ id: 'manual', name: 'Probar manualmente', type: 'n8n-nodes-base.manualTrigger',
    typeVersion: 1, position: [0, 0], parameters: {} }];
  for (const [index, [name, jsCode]] of steps.entries()) {
    nodes.push({ id: `step-${index + 1}`, name, type: 'n8n-nodes-base.code', typeVersion: 2,
      position: [(index + 1) * 260, 0], parameters: { jsCode } });
  }
  return {
    name: `Práctica · ${lesson.title}`, active: false, nodes,
    connections: Object.fromEntries(nodes.slice(0, -1).map((node, i) =>
      [node.name, { main: [[{ node: nodes[i + 1].name, type: 'main', index: 0 }]] }])),
    settings: { executionOrder: 'v1' },
  };
}
