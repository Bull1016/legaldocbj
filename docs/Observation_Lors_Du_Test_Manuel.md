### Apres la connexion en tant que superadmin :

1. page d'erreur quand je clique sur le bouton pour mon profil (initiales affichés)
2. apres que l'admin ai activé la verification a deux facteurs, le rediriger vers son dashboard (/admin)
3. Sur /admin/demarches, regrouper les actions dans un menu deroulant
4. enregistrer les categories de demarche dans la base de données. Lors de l'ajout ou la modification d'une demarche, afficher une liste deroulante avec barre de recherche lorsque le champ de la categorie est cliquée. Filtrer automatiquement la barre de recherche en fonction de la recherche utilisateur. Si la recherche ne donne aucun resultat, au lieu du message generique "non trouver", afficher bouton "Ajouter", le clic ajoute une nouvelle categorie à la base de donnée et la selectionne automatiquement.
5. apres ajout ou mise a jour d'une demarche, actualiser automatiquement la liste des demarches
6. sur la liste des demarches, changer les champs de la colonne statut avec un switch qui change le statut d'une demande. Demander confirmation à l'utilisateur avant mis à jour du statut
7. mets en place les uuid sur la base de donnée et utilise les desormain pour les liens au lieu des ids
8. lors de la configuration des champs d'une demande, affiche un "?" au niveau du champ "ordre de tri" qui au survol affiche un texte expliquant ce que fait le champs. Creer le sous forme de composant reutilisable.
9. espace les elements du formulaire de la configuration des champs pour rendre agreable l'experience utilisateur
10. mets a jour le formulaire des modeles d'actes. Utilise l'espace disponible au lieu de serrer les champs sur la gauche. Verifie aussi si d'autres pages n'ont pas le meme probleme
11. gere les categories d'actes de la meme maniere que les categories de demarches (point 4)
12. affiche le "?" du point 8 sur le champ "texte du modele" du formulaire des modeles d'acte
13. sur le formulaire des modeles d'acte, remplace le textearea de champ a remplir par un tableau contenant les lignes. Mettre un bouton plus sur le tableau qui ajoute une ligne a la fin du tableau. Mettre automatiquement l'utilisateur sur la premiere colonne de cette ligne (la colonne clé). On peut supprimer une ligne grace a une iconne trash présente a la fin de la ligne
14. Sur la liste des modeles d'actes, modifie la colonne etat en suivant les directives du point 6. Pareil pour la colonne accès. Sauf que dans le cas de ce dernier, lors d'un passage vers payant demander obligatoirement le prix lors de la confirmation.
15. Gerer les categories d'article comme au point 4
15. Sur le formulaire des articles, utilise un champ de texte enrichi pour le contenu de l'article
16. Sur la liste des articles, ajouter une colonne action sur le tableau qui affiche dans un menu deroulant pour chaque ligne l'edition (redirection vers modification d'un article) et la suppression (confirmation puis suppression d'un article)
17. Gerer la colonne etat sur la liste des articles comme le switch au point 6
18. Sur le journal d'audit, enlever le bouton qui déclenche le filtre et filtrer automatiquement quand l'action ou la recherche change
19. Enleve la colonne "cible" sur la liste du journal d'audit

Ne suppose rien, en cas de doute pose des questions
