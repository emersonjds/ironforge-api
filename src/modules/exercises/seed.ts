import type { exercises } from '../../shared/db/schema/index.js';

type ExerciseSeed = typeof exercises.$inferInsert;

export const GLOBAL_EXERCISES: ExerciseSeed[] = [
  {
    name: 'Supino reto com barra',
    instructions:
      'Deite no banco, pés firmes no chão, escápulas retraídas.\nSegure a barra com pegada pouco mais larga que os ombros e desça controlado até tocar de leve o peito, cotovelos a 45 graus do tronco.\nEmpurre a barra de volta sem tirar os glúteos do banco.\nErro comum: Não arqueie a lombar nem deixe os cotovelos abrirem 90 graus — sobrecarrega o ombro.',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'shoulders_front'],
    equipment: 'barbell',
    movementPattern: 'push_h',
    requiresSpotter: true,
  },
  {
    name: 'Supino inclinado com halteres',
    instructions:
      'Ajuste o banco entre 30 e 45 graus de inclinação.\nSegure os halteres na altura do peito, cotovelos a 45 graus do tronco.\nEmpurre os halteres para cima até quase travar o cotovelo, sem bater um no outro.\nDesça controlado até sentir alongamento no peito.\nErro comum: Não incline o banco além de 45 graus — o estímulo migra para o ombro.',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders_front', 'triceps'],
    equipment: 'dumbbell',
    movementPattern: 'push_h',
  },
  {
    name: 'Crucifixo no cabo',
    instructions:
      'Ajuste as polias na altura desejada e dê um passo à frente.\nCom os cotovelos levemente flexionados, abra os braços controlando a descida até sentir alongamento no peito.\nContraia o peito e traga os cabos para o centro à frente do corpo.\nErro comum: Não flexione e estenda o cotovelo durante o movimento — o trabalho é só no ombro.',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders_front'],
    equipment: 'cable',
    movementPattern: 'isolation',
    muscleEmphasis: 'stretch',
  },
  {
    name: 'Flexão de braço',
    instructions:
      'Apoie as mãos no chão um pouco mais largas que os ombros, corpo alinhado da cabeça aos pés.\nDesça o peito em direção ao chão mantendo cotovelos a 45 graus do tronco.\nEmpurre o chão para voltar à posição inicial sem deixar o quadril cair.\nContraia o core durante todo o movimento para não arquear a lombar.',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'core'],
    equipment: 'bodyweight',
    movementPattern: 'push_h',
  },
  {
    name: 'Supino reto no smith',
    instructions:
      'Deite no banco posicionado sob a barra do smith, pés firmes no chão.\nDestrave a barra e desça controlado até tocar de leve o peito.\nEmpurre a barra de volta até quase travar o cotovelo.\nMantenha as escápulas retraídas durante toda a execução.',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'shoulders_front'],
    equipment: 'smith',
    movementPattern: 'push_h',
  },
  {
    name: 'Barra fixa pronada',
    instructions:
      'Segure a barra com pegada pronada, um pouco mais larga que os ombros.\nParta de um dead hang, braços totalmente estendidos.\nPuxe o corpo para cima até o queixo passar da barra, levando os cotovelos para baixo e para trás.\nDesça controlado até estender os braços por completo.\nErro comum: Não balance o corpo para gerar impulso.',
    primaryMuscle: 'back_lats',
    secondaryMuscles: ['biceps', 'back_upper'],
    equipment: 'bodyweight',
    movementPattern: 'pull_v',
    difficultyLevel: 'advanced',
  },
  {
    name: 'Puxada frontal',
    instructions:
      'Sente-se e ajuste o apoio das coxas, segure a barra um pouco mais larga que os ombros.\nPuxe a barra até a altura do peito, levando os cotovelos para baixo e para trás.\nContraia as costas no final do movimento antes de voltar controlado.\nErro comum: Não puxe a barra atrás da nuca — machuca o ombro.',
    primaryMuscle: 'back_lats',
    secondaryMuscles: ['biceps'],
    equipment: 'cable',
    movementPattern: 'pull_v',
  },
  {
    name: 'Remada curvada com barra',
    instructions:
      'Incline o tronco à frente mantendo a lombar neutra e os joelhos levemente flexionados.\nSegure a barra com pegada pronada, braços estendidos.\nPuxe a barra em direção ao abdômen, cotovelos próximos ao corpo.\nDesça controlado sem perder a postura da coluna.\nErro comum: Não arredonde a lombar — risco alto de lesão.',
    primaryMuscle: 'back_upper',
    secondaryMuscles: ['back_lats', 'biceps'],
    equipment: 'barbell',
    movementPattern: 'pull_h',
    difficultyLevel: 'advanced',
  },
  {
    name: 'Remada sentada na polia',
    instructions:
      'Sente-se com os joelhos levemente flexionados e segure o puxador.\nPuxe em direção ao abdômen mantendo o tronco ereto, cotovelos próximos ao corpo.\nContraia as escápulas no final do movimento.\nRetorne controlado sem deixar o tronco balançar para gerar impulso.',
    primaryMuscle: 'back_upper',
    secondaryMuscles: ['back_lats', 'biceps'],
    equipment: 'cable',
    movementPattern: 'pull_h',
  },
  {
    name: 'Remada com apoio no peito',
    instructions:
      'Deite de bruços em um banco inclinado, peito apoiado, segurando um halter em cada mão.\nPuxe os halteres em direção ao quadril, cotovelos próximos ao corpo.\nContraia as costas no topo do movimento.\nDesça controlado até estender os braços por completo.\nErro comum: Não levante o peito do banco para gerar impulso.',
    primaryMuscle: 'back_upper',
    secondaryMuscles: ['back_lats', 'biceps'],
    equipment: 'dumbbell',
    movementPattern: 'pull_h',
  },
  {
    name: 'Remada cavalinho',
    instructions:
      'Posicione-se sobre a barra com o tronco inclinado à frente e a coluna neutra.\nSegure a pegada com os dois braços e puxe a barra em direção ao abdômen, cotovelos próximos ao corpo.\nContraia as costas no topo antes de descer controlado.\nErro comum: Não arredonde a lombar para completar a repetição.',
    primaryMuscle: 'back_upper',
    secondaryMuscles: ['back_lats', 'biceps'],
    equipment: 'barbell',
    movementPattern: 'pull_h',
  },
  {
    name: 'Levantamento terra',
    instructions:
      'Posicione a barra sobre o meio dos pés, quadril para trás, coluna neutra e peito aberto.\nSegure a barra e, antes de puxar, tire a folga tensionando os braços.\nSuba estendendo quadril e joelhos ao mesmo tempo, mantendo a barra próxima às pernas.\nTermine em pé, quadril totalmente estendido, sem hiperestender a lombar.\nErro comum: Não arredonde a lombar durante a puxada — é o erro que mais causa lesão.',
    primaryMuscle: 'back_lower',
    secondaryMuscles: ['hamstrings', 'glutes'],
    equipment: 'barbell',
    movementPattern: 'hinge',
    difficultyLevel: 'advanced',
    requiresSpotter: false,
  },
  {
    name: 'Agachamento livre com barra',
    instructions:
      'Posicione a barra sobre os trapézios, pés na largura dos ombros.\nDesça flexionando quadril e joelhos ao mesmo tempo, mantendo o peito aberto e os joelhos alinhados com os pés.\nDesça até pelo menos a linha dos quadris abaixo dos joelhos.\nSuba empurrando o chão com os pés até estender completamente.\nErro comum: Não deixe os joelhos colapsarem para dentro.',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes', 'hamstrings'],
    equipment: 'barbell',
    movementPattern: 'squat',
    difficultyLevel: 'advanced',
    requiresSpotter: true,
  },
  {
    name: 'Leg press',
    instructions:
      'Sente-se no aparelho com os pés na plataforma, na largura dos ombros.\nDestrave o carro e desça controlado até formar cerca de 90 graus no joelho.\nEmpurre a plataforma até quase estender o joelho, sem travar completamente.\nErro comum: Não tire os glúteos do encosto nem deixe os joelhos fecharem para dentro.',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes'],
    equipment: 'machine',
    movementPattern: 'squat',
  },
  {
    name: 'Cadeira extensora',
    instructions:
      'Sente-se no aparelho com o apoio na altura dos tornozelos e as costas apoiadas no encosto.\nEstenda os joelhos até quase travar, contraindo o quadríceps.\nDesça controlado até a posição inicial sem deixar o peso bater.\nErro comum: Não use impulso do tronco para completar a repetição.',
    primaryMuscle: 'quads',
    secondaryMuscles: [],
    equipment: 'machine',
    movementPattern: 'isolation',
  },
  {
    name: 'Agachamento goblet',
    instructions:
      'Segure um haltere ou kettlebell junto ao peito, cotovelos apontando para baixo.\nDesça flexionando quadril e joelhos, mantendo o peito aberto.\nDesça até os cotovelos tocarem levemente a parte interna dos joelhos.\nSuba empurrando o chão com os pés.\nErro comum: Não deixe o peso puxar o tronco para frente.',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes', 'core'],
    equipment: 'kettlebell',
    movementPattern: 'squat',
    difficultyLevel: 'beginner',
  },
  {
    name: 'Agachamento no smith',
    instructions:
      'Posicione a barra do smith sobre os trapézios, pés um pouco à frente do quadril.\nDestrave a barra e desça controlado flexionando quadril e joelhos.\nSuba empurrando o chão até quase estender o joelho.\nMantenha o peito aberto durante toda a execução.',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes'],
    equipment: 'smith',
    movementPattern: 'squat',
  },
  {
    name: 'Afundo caminhando com halteres',
    instructions:
      'Segure um halter em cada mão ao lado do corpo, em pé.\nDê um passo à frente e desça até o joelho de trás quase tocar o chão.\nEmpurre o chão com a perna da frente e avance trazendo a perna de trás para o próximo passo.\nMantenha o tronco ereto durante todo o deslocamento.\nErro comum: Não deixe o joelho da frente ultrapassar demais a ponta do pé de forma instável.',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes', 'hamstrings'],
    equipment: 'dumbbell',
    movementPattern: 'lunge',
    isUnilateral: true,
  },
  {
    name: 'Subida no step',
    instructions:
      'Fique em pé de frente para um step ou caixote na altura do joelho, halteres ao lado do corpo.\nApoie um pé totalmente sobre o step e empurre o corpo para cima até estender a perna.\nSuba sem impulsionar com o pé de trás.\nDesça controlado de volta à posição inicial.\nErro comum: Não deixe o joelho de apoio colapsar para dentro.',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes'],
    equipment: 'dumbbell',
    movementPattern: 'lunge',
    isUnilateral: true,
    difficultyLevel: 'beginner',
  },
  {
    name: 'Mesa flexora',
    instructions:
      'Deite de bruços no aparelho com o apoio dos tornozelos logo acima do calcanhar.\nFlexione os joelhos trazendo o rolo em direção aos glúteos.\nContraia os posteriores no topo do movimento.\nDesça controlado sem deixar o peso bater na pilha.\nErro comum: Não levante o quadril do banco para completar a repetição.',
    primaryMuscle: 'hamstrings',
    secondaryMuscles: [],
    equipment: 'machine',
    movementPattern: 'isolation',
  },
  {
    name: 'Levantamento terra romeno',
    instructions:
      'Segure a barra na frente das coxas, joelhos levemente flexionados.\nLeve o quadril para trás, descendo a barra rente às pernas, mantendo a coluna neutra.\nDesça até sentir alongamento nos posteriores, sem perder a postura.\nSuba estendendo o quadril até voltar à posição ereta.\nErro comum: Não arredonde a lombar durante a descida.',
    primaryMuscle: 'hamstrings',
    secondaryMuscles: ['glutes', 'back_lower'],
    equipment: 'barbell',
    movementPattern: 'hinge',
  },
  {
    name: 'Elevação pélvica',
    instructions:
      'Apoie a parte superior das costas em um banco, barra sobre o quadril, pés apoiados no chão.\nEmpurre o quadril para cima até o corpo formar uma linha reta dos ombros aos joelhos.\nContraia os glúteos com força no topo.\nDesça controlado sem tocar o chão com o quadril entre as repetições.\nErro comum: Não hiperestenda a lombar no topo do movimento.',
    primaryMuscle: 'glutes',
    secondaryMuscles: ['hamstrings'],
    equipment: 'barbell',
    movementPattern: 'hinge',
  },
  {
    name: 'Swing com kettlebell',
    instructions:
      'Fique em pé com os pés na largura dos ombros, kettlebell à frente do corpo.\nLeve o quadril para trás e projete o kettlebell entre as pernas.\nEstenda o quadril com força para impulsionar o kettlebell até a altura do peito.\nDeixe o kettlebell descer pela inércia e repita o movimento.\nO impulso vem do quadril, não dos braços — não puxe o peso com os ombros.',
    primaryMuscle: 'glutes',
    secondaryMuscles: ['hamstrings', 'core'],
    equipment: 'kettlebell',
    movementPattern: 'hinge',
  },
  {
    name: 'Agachamento búlgaro',
    instructions:
      'Apoie o peito do pé de trás em um banco atrás do corpo, pé da frente afastado o suficiente.\nDesça flexionando o joelho da frente até quase 90 graus.\nMantenha o tronco ereto e o joelho alinhado com o pé.\nSuba empurrando o chão com a perna da frente.\nErro comum: Não deixe o joelho da frente ultrapassar demais a linha do pé de forma instável.',
    primaryMuscle: 'glutes',
    secondaryMuscles: ['quads', 'hamstrings'],
    equipment: 'dumbbell',
    movementPattern: 'lunge',
    isUnilateral: true,
    difficultyLevel: 'advanced',
  },
  {
    name: 'Levantamento terra sumô',
    instructions:
      'Posicione os pés bem afastados, pontas levemente para fora, barra sobre o meio dos pés.\nSegure a barra por dentro das pernas, coluna neutra e peito aberto.\nSuba estendendo quadril e joelhos ao mesmo tempo, mantendo a barra próxima ao corpo.\nTermine em pé, sem hiperestender a lombar.\nErro comum: Não arredonde a lombar durante a puxada.',
    primaryMuscle: 'glutes',
    secondaryMuscles: ['hamstrings', 'back_lower'],
    equipment: 'barbell',
    movementPattern: 'hinge',
    difficultyLevel: 'advanced',
  },
  {
    name: 'Panturrilha em pé',
    instructions:
      'Posicione os ombros sob o apoio e a ponta dos pés na plataforma.\nDesça os calcanhares o máximo possível para alongar a panturrilha.\nSuba na ponta dos pés contraindo a panturrilha com força.\nControle a descida sem deixar o peso cair.',
    primaryMuscle: 'calves',
    secondaryMuscles: [],
    equipment: 'machine',
    movementPattern: 'isolation',
  },
  {
    name: 'Panturrilha sentado',
    instructions:
      'Sente-se no aparelho com os joelhos sob o apoio e a ponta dos pés na plataforma.\nDesça os calcanhares para alongar a panturrilha.\nSuba na ponta dos pés contraindo com força no topo.\nErro comum: Evite descer rápido demais — controle o movimento nas duas fases.',
    primaryMuscle: 'calves',
    secondaryMuscles: [],
    equipment: 'machine',
    movementPattern: 'isolation',
  },
  {
    name: 'Panturrilha em pé com halteres',
    instructions:
      'Segure um halter em cada mão, em pé com a ponta dos pés em um step ou anteparo.\nDesça os calcanhares para alongar a panturrilha.\nSuba na ponta dos pés contraindo com força.\nErro comum: Não use impulso do joelho para completar a repetição.',
    primaryMuscle: 'calves',
    secondaryMuscles: [],
    equipment: 'dumbbell',
    movementPattern: 'isolation',
    difficultyLevel: 'beginner',
  },
  {
    name: 'Desenvolvimento militar',
    instructions:
      'Segure a barra na altura dos ombros, cotovelos levemente à frente do corpo.\nContraia o core e os glúteos para estabilizar a coluna.\nEmpurre a barra para cima até estender totalmente os braços acima da cabeça.\nDesça controlado até a posição inicial.\nErro comum: Não hiperestenda a lombar para compensar a falta de mobilidade de ombro.',
    primaryMuscle: 'shoulders_front',
    secondaryMuscles: ['triceps', 'shoulders_side'],
    equipment: 'barbell',
    movementPattern: 'push_v',
    difficultyLevel: 'advanced',
  },
  {
    name: 'Desenvolvimento com halteres',
    instructions:
      'Sente-se ou fique em pé com um halter em cada mão na altura dos ombros.\nEmpurre os halteres para cima até quase estender totalmente os braços.\nDesça controlado até a posição inicial.\nMantenha o core contraído para não arquear a lombar.',
    primaryMuscle: 'shoulders_front',
    secondaryMuscles: ['triceps', 'shoulders_side'],
    equipment: 'dumbbell',
    movementPattern: 'push_v',
  },
  {
    name: 'Elevação lateral com halteres',
    instructions:
      'Fique em pé com um halter em cada mão ao lado do corpo, cotovelos levemente flexionados.\nEleve os braços lateralmente até a altura dos ombros.\nDesça controlado até a posição inicial.\nErro comum: Não use impulso do tronco — o movimento vem só do ombro.',
    primaryMuscle: 'shoulders_side',
    secondaryMuscles: [],
    equipment: 'dumbbell',
    movementPattern: 'isolation',
  },
  {
    name: 'Elevação lateral no cabo',
    instructions:
      'Posicione a polia baixa ao lado do corpo e segure o cabo.\nEleve o braço lateralmente até a altura do ombro, cotovelo levemente flexionado.\nDesça controlado sentindo a tensão constante do cabo.\nErro comum: Não gire o tronco para ajudar a subir o peso.',
    primaryMuscle: 'shoulders_side',
    secondaryMuscles: [],
    equipment: 'cable',
    movementPattern: 'isolation',
  },
  {
    name: 'Crucifixo inverso na máquina',
    instructions:
      'Sente-se de frente para o aparelho, peito apoiado no encosto, segurando os punhos.\nAbra os braços para trás contraindo a parte posterior do ombro e as costas.\nRetorne controlado até a posição inicial sem deixar o peso bater.\nErro comum: Não eleve os ombros em direção às orelhas durante o movimento.',
    primaryMuscle: 'shoulders_rear',
    secondaryMuscles: ['back_upper'],
    equipment: 'machine',
    movementPattern: 'isolation',
  },
  {
    name: 'Afastamento com elástico',
    instructions:
      'Segure o elástico à frente do corpo com os braços estendidos na altura dos ombros.\nAfaste as mãos abrindo os braços até o elástico tocar o peito.\nContraia as escápulas no final do movimento.\nRetorne controlado sem deixar o elástico puxar os braços de volta rápido demais.',
    primaryMuscle: 'shoulders_rear',
    secondaryMuscles: ['back_upper'],
    equipment: 'band',
    movementPattern: 'isolation',
    difficultyLevel: 'beginner',
  },
  {
    name: 'Face pull',
    instructions:
      'Ajuste a polia na altura dos olhos e segure a corda com as palmas voltadas uma para a outra.\nPuxe a corda em direção ao rosto, separando as mãos e levando os cotovelos para trás e para cima.\nContraia a parte posterior do ombro no final do movimento.\nRetorne controlado sem deixar o peso bater na pilha.',
    primaryMuscle: 'shoulders_rear',
    secondaryMuscles: ['back_upper'],
    equipment: 'cable',
    movementPattern: 'pull_h',
  },
  {
    name: 'Rosca direta com barra',
    instructions:
      'Fique em pé segurando a barra com pegada supinada, cotovelos próximos ao tronco.\nFlexione os cotovelos levando a barra até a altura do peito.\nContraia o bíceps no topo antes de descer controlado.\nErro comum: Não balance o tronco para gerar impulso.',
    primaryMuscle: 'biceps',
    secondaryMuscles: ['forearms'],
    equipment: 'barbell',
    movementPattern: 'isolation',
  },
  {
    name: 'Rosca martelo',
    instructions:
      'Fique em pé com um halter em cada mão, pegada neutra, palmas voltadas para o corpo.\nFlexione os cotovelos levando os halteres até a altura do ombro sem girar o punho.\nDesça controlado até estender o braço por completo.\nErro comum: Não use impulso do ombro para levantar o peso.',
    primaryMuscle: 'biceps',
    secondaryMuscles: ['forearms'],
    equipment: 'dumbbell',
    movementPattern: 'isolation',
  },
  {
    name: 'Rosca scott',
    instructions:
      'Apoie a parte de trás do braço no banco scott, pegada supinada na barra.\nDesça a barra controlada até quase estender totalmente o cotovelo.\nFlexione o cotovelo trazendo a barra até a altura do ombro.\nErro comum: Não solte o peso na fase excêntrica — controle sempre a descida.',
    primaryMuscle: 'biceps',
    secondaryMuscles: ['forearms'],
    equipment: 'barbell',
    movementPattern: 'isolation',
    muscleEmphasis: 'stretch',
  },
  {
    name: 'Tríceps testa',
    instructions:
      'Deite no banco segurando a barra com os braços estendidos acima do peito.\nFlexione apenas os cotovelos, descendo a barra em direção à testa.\nMantenha os cotovelos apontando para o teto durante todo o movimento.\nEstenda os cotovelos de volta até a posição inicial.\nErro comum: Não abra os cotovelos para os lados — perde o foco no tríceps.',
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    equipment: 'barbell',
    movementPattern: 'isolation',
    variationType: 'skull_crusher',
  },
  {
    name: 'Tríceps na polia',
    instructions:
      'Segure a barra ou corda na polia alta, cotovelos fixos junto ao tronco.\nEstenda os cotovelos empurrando o peso para baixo até quase travar o braço.\nContraia o tríceps no final do movimento.\nRetorne controlado sem deixar os cotovelos se afastarem do corpo.',
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    equipment: 'cable',
    movementPattern: 'isolation',
  },
  {
    name: 'Supino fechado',
    instructions:
      'Deite no banco e segure a barra com pegada mais fechada que a largura dos ombros.\nDesça a barra controlada até tocar de leve o peito, cotovelos próximos ao tronco.\nEmpurre a barra de volta estendendo os cotovelos.\nErro comum: Não abra os cotovelos para os lados — tira o foco do tríceps e sobrecarrega o ombro.',
    primaryMuscle: 'triceps',
    secondaryMuscles: ['chest', 'shoulders_front'],
    equipment: 'barbell',
    movementPattern: 'push_h',
  },
  {
    name: 'Rosca de punho',
    instructions:
      'Sente-se e apoie os antebraços nas coxas ou em um banco, palmas voltadas para cima, segurando halteres.\nDeixe o peso descer flexionando o punho para trás.\nFlexione o punho para cima contraindo o antebraço.\nUse cargas leves e controle o movimento sem balançar o antebraço.',
    primaryMuscle: 'forearms',
    secondaryMuscles: [],
    equipment: 'dumbbell',
    movementPattern: 'isolation',
    difficultyLevel: 'beginner',
  },
  {
    name: "Caminhada do fazendeiro",
    instructions:
      'Segure um halter pesado em cada mão ao lado do corpo, ombros para trás e core contraído.\nCaminhe com passos curtos e controlados mantendo a postura ereta.\nErro comum: Não deixe os ombros caírem para frente nem incline o tronco para os lados.',
    primaryMuscle: 'forearms',
    secondaryMuscles: ['core'],
    equipment: 'dumbbell',
    movementPattern: 'carry',
    difficultyLevel: 'beginner',
  },
  {
    name: 'Prancha',
    instructions:
      'Apoie os antebraços e a ponta dos pés no chão, cotovelos alinhados com os ombros.\nMantenha o corpo em linha reta da cabeça aos calcanhares.\nContraia o abdômen e os glúteos para não deixar o quadril cair ou subir.\nRespire de forma controlada durante todo o tempo mantido.',
    primaryMuscle: 'core',
    secondaryMuscles: [],
    equipment: 'bodyweight',
    movementPattern: 'isolation',
    difficultyLevel: 'beginner',
  },
  {
    name: 'Elevação de pernas na barra',
    instructions:
      'Pendure-se na barra com os braços estendidos, ombros ativos.\nEleve as pernas estendidas ou flexionadas até pelo menos a altura do quadril.\nContraia o abdômen no topo do movimento.\nDesça controlado sem balançar o corpo.\nErro comum: Não use impulso do tronco para jogar as pernas para cima.',
    primaryMuscle: 'core',
    secondaryMuscles: [],
    equipment: 'bodyweight',
    movementPattern: 'isolation',
    difficultyLevel: 'advanced',
  },
  {
    name: 'Abdominal na polia',
    instructions:
      'Ajoelhe-se de frente para a polia alta, segurando a corda ao lado da cabeça.\nFlexione o tronco levando os cotovelos em direção aos joelhos, contraindo o abdômen.\nRetorne controlado sem deixar o peso bater na pilha.\nO movimento vem da flexão da coluna, não do quadril.',
    primaryMuscle: 'core',
    secondaryMuscles: [],
    equipment: 'cable',
    movementPattern: 'isolation',
  },
];
