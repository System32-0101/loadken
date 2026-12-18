/**
 * Words that point to each intent, in English and Spanish.
 * Lowercase and without accents (ñ is n). A trailing * matches any ending, + is a space and # is a number.
 */
export const intents = {
  backend: `
    api apis endpoint* route routes ruta rutas controller* controlador* middleware* server* servidor*
    backend service* servicio* webhook* request* peticion* queue* cola colas cron job jobs session*
    sesion* upload* websocket* login logout port puerto payload* command* comando* flag flags
    callback* notification* notificacion* business+logic logica+de+negocio sign+in log+in
    charge* cobr* subscri* suscri* coupon* cupon* refund* reembols* factura* invoice*
    payment* pago* expire* caduc* reject* 400 401 403 404 422 500 502 business+rule*
    regla*+de+negocio stripe cancel* worker* scheduled programad* orm validat* valida`,
  frontend: `
    i18n l10n locali* internationali* internacionali* translat* traduc* traduz* idioma* multilingu*
    component* componente* button* boton* form forms formulario* modal* dialog* menu* page pages pagina
    paginas pantalla* screen* ui interfaz css style* estilo* layout* responsive mobile movil* dark+mode
    modo+oscuro animation* animacion* header footer sidebar navbar dropdown* desplegable* icon icons icono*
    color* browser* navegador* click* clic hover scroll* landing* hydration hidratacion render* accessib*
    accesib* keyboard teclado input* image* imagen* tooltip* toast* picker* search+box section* seccion*
    theme* frontend align* alinea* center* centra* pixel* font* tipografia*
    popup* spinner* skeleton* field fields campo* margin* padding overlap* solapa* html
    svg safari chrome iphone ipad zoom avatar card cards tarjeta* carousel slider* tab
    tabs vista* enlace* loading+state settings+page
    pinta* repinta* repaint*`,
  refactoring: `
    refactor* split* divid* separa separar extract* extrae* rename* renombr* clean+up cleanup limpia*
    simplif* duplicat* duplicad* repetid* migrate migrating migra migrar upgrade* convert convierte
    convertir unif* legacy rewrite* reescrib* dead+code codigo+muerto too+long too+many+things
    demasiado+larg* demasiadas+cosas lineas old antigu* viejo* vieja* move+the mueve
    reorganiz* moving move+to over+to pasa+todo a+typescript to+typescript modulariz*
    copy+paste copypaste same+code mismo+codigo pull+out unused sin+usar spaghetti get+rid+of
    desfasad* outdated deprecated obsolet*`,
  database: `
    database* base+de+datos bases+de+datos db bbdd schema* esquema* create+table alter+table drop+table
    users+table query queries
    consulta* index indexes indices indice migration* migracion* column* columna* sql foreign+key relation*
    relacion* relacionada* seed* row rows fila filas transaction* transaccion* backup* record records registros
    data+model modelo+de+datos join joins constraint* insert* upsert* redis sqlite dump
    restore orm unique+key clave+primaria primary+key`,
  testing: `
    test tests tested testing tester testea* prueba pruebas spec specs coverage cobertura mock* flaky e2e
    end+to+end de+principio+a+fin assert* snapshot*
    comprueb* verif* cubre* cubrir cover covered edge+case* casos+raros regression* regresion*`,
  security: `
    secur* segur* vulnerab* auth authent* authoriz* autentic* autoriz* permission* permiso* password*
    contrasena* token* login injection inyeccion xss csrf cors rate+limit* protect* protege* private
    privad* admin* role roles rol encrypt* cifra* secret* attack* ataque* brute+force sanitiz* hack*
    abuse* abuso* spam* per+minute
    other+user* otro+usuario otros+usuarios shouldn't+be+able not+be+able no+deberia+poder
    no+deberian+poder anyone+can cualquiera+puede can+see pueden+ver puede+ver raw+html
    exploit* expose* expuest* leaked api+key* 2fa mfa access acceso* reset+link* viewer*
    phishing`,
  seo: `
    seo google buscador* search+engine* search+result* sitemap* meta+tag* meta+description* metadata
    metadatos canonical* robots structured+data datos+estructurados schema.org rank ranks ranking*
    posicionamiento open+graph crawler* crawling crawled search+console
    organic* trafico+organico organico hreflang backlink* snippet* duplicate+content`,
  devops: `
    deploy* desplieg* desplegar* container* contenedor* ci cd pipeline* workflow* release* production
    produccion staging infra* hosting vps publish* publica publicar rollback* monitor* health+check
    env+var* variables+de+entorno ssl certificate* certificado*
    k8s kubernetes pod pods cluster* helm nginx terraform aws vercel netlify prod preproduccion
    dns logs alert* alerta* restart* reinici* build+fails despleg*`,
  documentation: `
    document documented documenting documenta documentar documentacion documentation docs readme changelog
    docstring* guide* guia* write+down typo* errata* tutorial* manual ayuda help+text onboarding
    por+escrito write+up wiki faq instrucciones instructions explain+how con+ejemplos
    with+examples notas+de+version release+notes`,
  marketing: `
    marketing copy headline* titular* campaign* campana* newsletter* launch* lanzamiento* landing*
    conversion* sign+up signing+up signups slogan* eslogan* cta call+to+action llamada+a+la+accion vend*
    sell selling pricing visitor* visitante* tagline* redes+sociales social+media convence*
    subject+line* asunto* precios converts black+friday promo* oferta* registrarse texto
    wording announce* anunci* ads anuncio* linkedin twitter audience audiencia persuad*
    tono tone blog+post* post+nuevo nuevo+post new+post post+about post+sobre entrada*+de+blog
    entrada*+del+blog articulo*+de+blog article+about articulo+sobre redacta* copywriting`,
  performance: `
    slow* lent* fast* rapid* speed* velocidad performance rendimiento perf optimi* tarda* memory memoria
    leak* cache* bundle* lag lags laggy tirones heavy pesa pesad* timeout* latenc* lighthouse lcp cpu
    seconds segundos freez* acelera*
    startup arranque arranca start+time takes #s #ms #gb #mb size tamano adelgaz* crawls
    forever etern* hangs cuelga* colgad* sluggish ram consume* se+arrastra`,
  architecture: `
    architect* arquitect* monorepo* microserv* decoupl* desacopl* structure* estructura* should+we
    deberiamos separate+service shared share compart* paquete* layer* capa capas folder* carpeta* pattern*
    patron* business+logic logica+de+negocio trade-off* tradeoff* adr organiz* boundar*
    separari* organizari* how+would+you como+lo+har* would+you swap* without+touching
    sin+tocar own+service propio+servicio where+should donde+deberia* coupling acopl*
    abstract* abstrac* merece+la+pena worth+it ddd hexagonal organizas`,
} as const;

export type Intent = keyof typeof intents;

/**
 * Intents that say where in the app a request is, not what to do there. In "test the header
 * menu", the task is testing; frontend only says where.
 */
export const AREAS: readonly Intent[] = ["frontend", "backend", "database"];
