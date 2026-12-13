export interface PageMeta {
  title: string;
  description: string;
}

export interface PagesModule {
  meta: {
    about: PageMeta;
    dataSources: PageMeta;
    howToRead: PageMeta;
  };
  chrome: {
    about: string;
    dataSources: string;
    howToRead: string;
    github: string;
    freeForever: string;
    noAds: string;
    openSource: string;
  };
  about: string;
  dataSources: string;
  howToRead: string;
}
